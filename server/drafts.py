"""Routes for draft reports. The assistant only writes text. This code saves it, and only a person can approve it."""

import json
import logging
import threading
import uuid
from collections.abc import Callable, Iterator
from queue import Queue
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session

from server.assistant.agent import PROMPT_VERSION, write_report
from server.assistant.checker import check
from server.assistant.facts import CaseFile
from server.assistant.model import Groq, Model
from server.assistant.report import SECTIONS, Claim
from server.assistant.search import Library
from server.database import AuditEntry, Case, Draft, now
from server.security import RateLimiter
from server.settings import Settings

log = logging.getLogger("pecunor")


class EditRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    claims: list[Claim] = Field(min_length=1, max_length=30)


class DecisionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    decision: Literal["approve", "reject"]
    reason: str = Field(default="", max_length=150)


def show(draft: Draft, library: Library) -> dict[str, Any]:
    keys = ("version", "state", "origin", "why_template", "model", "repaired", "created_by", "created", "decided_by",
            "decided", "reason", "claims")  # fmt: skip
    cited = dict.fromkeys(d for c in draft.claims for d in c["documents"] if d in library.notes)
    return {k: getattr(draft, k) for k in keys} | {"documents": {d: library.source(d) for d in cited}}


def draft_routes(
    engine: Engine,
    cfg: Settings,
    limiter: RateLimiter,
    get_db: Callable[..., Any],
    get_user: Callable[..., str],
    details: Callable[[Case], dict[str, Any]],
    model: Model | None,
) -> APIRouter:
    router = APIRouter(prefix="/api/cases/{case_id}/drafts")
    library = Library()
    if model is None and cfg.groq_api_key:
        model = Groq(cfg.groq_api_key, cfg.groq_model)
    busy = threading.Lock()  # one report at a time: small server, small free limit
    Db = Annotated[Session, Depends(get_db)]
    User = Annotated[str, Depends(get_user)]

    def get_case(db: Session, case_id: str, lock: bool = False) -> Case:
        case = db.get(Case, case_id[:20], with_for_update=lock)
        if case is None:
            raise HTTPException(404, "Case not found.")
        return case

    def newest(case: Case, version: int) -> Draft:
        """People may only change the version that they are looking at."""
        if not case.drafts or version > case.drafts[0].version or version < 1:
            raise HTTPException(404, "Draft not found.")
        if version != case.drafts[0].version:
            raise HTTPException(409, "There is a newer version of this draft. Load the page again.")
        return case.drafts[0]

    def save(db: Session, case: Case, action: str, detail: str, **values: Any) -> Draft:
        """Add the next version. An older version that was open or approved is replaced, so approval is needed again."""
        last = case.drafts[0].version if case.drafts else 0
        for old in case.drafts:
            if old.state in ("draft", "approved"):
                old.state = "replaced"
        draft = Draft(case_id=case.id, version=last + 1, **values)
        db.add(draft)
        db.add(
            AuditEntry(
                case_id=case.id, actor=draft.created_by, action=action, detail=f"Version {last + 1}: {detail}"[:200]
            )
        )
        db.commit()
        db.refresh(draft)
        return draft

    @router.get("")
    def list_drafts(case_id: str, db: Db) -> dict[str, Any]:
        return {"drafts": [show(d, library) for d in get_case(db, case_id).drafts], "sections": SECTIONS}

    @router.post("")
    def create_draft(case_id: str, db: Db, user: User) -> StreamingResponse:
        facts = CaseFile(details(get_case(db, case_id)), library)
        if not limiter.allow(f"draft:{user}", cfg.drafts_per_minute):
            raise HTTPException(429, "Too many drafts. Wait a minute.")
        today = select(func.count()).select_from(Draft).where(Draft.calls > 0, Draft.created >= now()[:10])
        why = "No AI model is set up on this server."
        chosen = model
        if model and (db.scalar(today) or 0) >= cfg.model_drafts_per_day:
            chosen, why = None, "The daily limit for AI drafts is used up."
        if not busy.acquire(blocking=False):
            raise HTTPException(429, "Another draft is being written. Try again in a moment.")

        lines: Queue[dict[str, Any] | None] = Queue()

        def work() -> None:
            """Runs in its own thread, so that a closed browser tab cannot stop the save half way."""
            try:
                report = write_report(facts, chosen, lambda step: lines.put({"step": step}), why)
                with Session(engine) as own:
                    draft = save(
                        own,
                        get_case(own, case_id, lock=True),
                        "draft",
                        "written by the AI model" if report.origin == "model" else "written from the template",
                        origin=report.origin,
                        claims=[c.model_dump() for c in report.claims],
                        why_template=report.why_template,
                        model=report.model if report.calls else "",
                        prompt_version=PROMPT_VERSION if report.calls else "",
                        calls=report.calls,
                        repaired=report.repaired,
                        created_by=user,
                    )
                    lines.put({"draft": show(draft, library)})
            except Exception:
                error_id = uuid.uuid4().hex[:8]
                log.exception("draft error %s", error_id)
                lines.put({"error": f"The draft could not be written. Reference: {error_id}"})
            finally:
                busy.release()
                lines.put(None)

        def stream() -> Iterator[str]:
            while (line := lines.get()) is not None:
                yield json.dumps(line, ensure_ascii=False) + "\n"

        try:
            threading.Thread(target=work, daemon=True).start()
        except RuntimeError:
            busy.release()
            raise
        return StreamingResponse(stream(), media_type="application/x-ndjson")

    @router.post("/{version}/edit", status_code=201)
    def edit_draft(case_id: str, version: int, body: EditRequest, db: Db, user: User) -> dict[str, Any]:
        case = get_case(db, case_id, lock=True)
        old = newest(case, version)
        result = check(body.claims, CaseFile(details(case), library))
        if not result["passed"]:
            message = "The fact check failed. Nothing was saved."
            raise HTTPException(422, {"message": message, "errors": result["errors"], "missing": result["missing"]})
        claims = [c.model_dump() for c in body.claims]
        if claims == old.claims:
            raise HTTPException(409, "Nothing was changed.")
        return show(save(db, case, "draft edit", f"edited from version {version}", origin="edited", claims=claims,
                         created_by=user), library)  # fmt: skip

    @router.post("/{version}/decision")
    def decide(case_id: str, version: int, body: DecisionRequest, db: Db, user: User) -> dict[str, Any]:
        case = get_case(db, case_id, lock=True)
        draft = newest(case, version)
        if draft.state != "draft":
            raise HTTPException(409, f"This version is already {draft.state}.")
        if body.decision == "reject" and not body.reason:
            raise HTTPException(422, "Please give a reason for the rejection.")
        draft.state = "approved" if body.decision == "approve" else "rejected"
        draft.decided_by, draft.decided, draft.reason = user, now(), body.reason
        detail = f"Version {version}" + (f": {body.reason}" if body.reason else "")
        db.add(AuditEntry(case_id=case.id, actor=user, action=f"draft {body.decision}", detail=detail[:200]))
        db.commit()
        return show(draft, library)

    return router
