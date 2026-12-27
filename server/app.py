"""FastAPI application."""

import json
import logging
import math
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable, Iterator
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path
from typing import Annotated, Any, Literal

import lightgbm as lgb
import numpy as np
from fastapi import Depends, FastAPI, Header, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from pecunor.reasons import clearer, explain
from server.assistant.model import Model
from server.database import AuditEntry, Case, Note, connect, load_cases
from server.drafts import draft_routes
from server.security import RateLimiter, check_password, create_token, read_token
from server.settings import Settings, load_settings

log = logging.getLogger("pecunor")
MAX_BODY_BYTES = 64_000
Status = Literal["new", "open", "escalated", "dismissed"]
# Action: (statuses it is allowed from, new status)
ACTIONS = {
    "open": ({"new", "escalated", "dismissed"}, "open"),
    "escalate": ({"open"}, "escalated"),
    "dismiss": ({"open"}, "dismissed"),
}


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class LoginRequest(StrictModel):
    username: str = Field(min_length=1, max_length=50)
    password: str = Field(min_length=1, max_length=200)


class ActionRequest(StrictModel):
    action: Literal["open", "escalate", "dismiss"]
    reason: str = Field(default="", max_length=200)


class NoteRequest(StrictModel):
    text: str = Field(min_length=1, max_length=2000)


class ScoreRequest(StrictModel):
    features: dict[str, float | None]


class Scorer:
    """The exported LightGBM model with its calibration."""

    def __init__(self, folder: Path):
        self.info = json.loads((folder / "model_info.json").read_text(encoding="utf-8"))
        self.model = lgb.Booster(model_file=str(folder / "model.txt"))

    def score(self, features: dict[str, float | None]) -> dict[str, Any]:
        names = self.info["features"]
        wrong = sorted(set(names) ^ set(features))
        if wrong:
            raise HTTPException(422, f"Missing or unknown features: {', '.join(wrong)[:300]}")
        values = [math.nan if (v := features[n]) is None else float(v) for n in names]
        if any(math.isinf(v) or abs(v) > 1e12 for v in values):
            raise HTTPException(422, "Feature values must be normal numbers.")
        row = np.array([values])
        raw = float(self.model.predict(row, raw_score=True)[0])
        fixed = self.info["calibration"]
        risk = 1 / (1 + math.exp(-(fixed["slope"] * raw + fixed["intercept"])))
        impact = self.model.predict(row, pred_contrib=True)[0][:-1].tolist()
        return {"risk": risk, "model": self.info["model"], "reasons": explain(names, values, impact)}


def readable(reasons: list[dict]) -> list[dict]:
    """The database was filled before the wording was improved, so old sentences are changed on the way out."""
    return [r | {"text": clearer(r["text"])} for r in reasons]


def summary(case: Case) -> dict[str, Any]:
    keys = ("id", "status", "risk", "flagged_count", "total_usd", "first_time", "last_time")
    # The list page draws a small picture of each case from `trail`.
    trail = [(t.source, t.target, t.flagged) for t in case.transactions]
    extra = {"reasons": readable(case.reasons), "account_count": len(case.accounts), "trail": trail}
    return {k: getattr(case, k) for k in keys} | extra


def details(case: Case) -> dict[str, Any]:
    transactions = [
        {
            k: getattr(t, k)
            for k in (
                "tx_id",
                "time",
                "source",
                "target",
                "amount_usd",
                "currency",
                "payment_format",
                "flagged",
                "risk",
            )  # fmt: skip
        }
        | {"reasons": readable(t.reasons)}
        for t in case.transactions
    ]
    return summary(case) | {
        "accounts": case.accounts,
        "transactions": transactions,
        "notes": [{"author": n.author, "text": n.text, "created": n.created} for n in case.notes],
        "audit": [{"actor": a.actor, "action": a.action, "detail": a.detail, "created": a.created} for a in case.audit],
    }


def create_app(settings: Settings | None = None, model: Model | None = None) -> FastAPI:
    cfg = settings or load_settings()
    engine = connect(cfg.database_url)
    limiter = RateLimiter()

    @asynccontextmanager
    async def lifespan(_: FastAPI) -> AsyncIterator[None]:
        log.info("loaded %d new cases", load_cases(engine, cfg.bundle_dir / "cases.json"))
        yield
        engine.dispose()

    app = FastAPI(title="Pecunor API", version="0.2.0", lifespan=lifespan)

    @app.middleware("http")
    async def guard(request: Request, call_next: Callable[[Request], Awaitable[Response]]) -> Response:
        """Rate limit, body size limit, safe errors and basic security headers."""
        client = request.client.host if request.client else "unknown"
        size = request.headers.get("content-length", "0")
        if not limiter.allow(f"all:{client}", cfg.requests_per_minute):
            response: Response = JSONResponse({"detail": "Too many requests. Wait a minute."}, 429)
        elif request.method == "POST" and (not size.isdigit() or int(size) > MAX_BODY_BYTES):
            response = JSONResponse({"detail": "Request is too large."}, 413)
        elif request.method == "POST" and "content-length" not in request.headers:
            response = JSONResponse({"detail": "Content-Length is required."}, 411)
        else:
            try:
                response = await call_next(request)
            except Exception:
                # Details go to the log only. The caller gets an id to report.
                error_id = uuid.uuid4().hex[:8]
                log.exception("error %s", error_id)
                response = JSONResponse({"detail": f"Server error. Reference: {error_id}"}, 500)
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Cache-Control"] = "no-store"
        return response

    # Added last, so it is the outer layer and error responses also get CORS headers.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=cfg.allowed_origins,
        allow_methods=["GET", "POST"],
        allow_headers=["Authorization", "Content-Type"],
    )

    def get_db() -> Iterator[Session]:
        with Session(engine) as db:
            yield db

    def get_user(authorization: Annotated[str, Header()] = "") -> str:
        user = read_token(authorization.removeprefix("Bearer "), cfg.jwt_secret) if cfg.login_enabled else None
        if user is None:
            raise HTTPException(401, "Please log in.")
        return user

    Db = Annotated[Session, Depends(get_db)]
    User = Annotated[str, Depends(get_user)]

    def get_case(db: Session, case_id: str, lock: bool = False) -> Case:
        case = db.get(Case, case_id[:20], with_for_update=lock)
        if case is None:
            raise HTTPException(404, "Case not found.")
        return case

    @lru_cache(maxsize=1)
    def scorer() -> Scorer:
        return Scorer(cfg.bundle_dir)

    @app.get("/api/health")
    def health() -> dict[str, Any]:
        assistant = "model" if model or cfg.groq_api_key else "template"
        return {"status": "ok", "login_enabled": cfg.login_enabled, "assistant": assistant}

    @app.get("/api/cases")
    def list_cases(
        db: Db,
        status: Status | None = None,
        limit: Annotated[int, Query(ge=1, le=100)] = 50,
        offset: Annotated[int, Query(ge=0, le=10_000)] = 0,
    ) -> dict[str, Any]:
        query = select(Case) if status is None else select(Case).where(Case.status == status)
        total = db.scalar(select(func.count()).select_from(query.subquery()))
        query = query.options(selectinload(Case.transactions))  # one extra query, not one per case
        rows = db.scalars(query.order_by(Case.risk.desc(), Case.id).limit(limit).offset(offset))
        return {"total": total, "cases": [summary(c) for c in rows]}

    @app.get("/api/cases/{case_id}")
    def read_case(case_id: str, db: Db) -> dict[str, Any]:
        return details(get_case(db, case_id))

    @app.get("/api/results")
    def results() -> Any:
        path = cfg.bundle_dir / "results.json"
        if not path.exists():
            raise HTTPException(404, "Not measured yet.")
        return json.loads(path.read_text(encoding="utf-8"))

    @app.post("/api/score")
    def score(body: ScoreRequest) -> dict[str, Any]:
        return scorer().score(body.features)

    @app.post("/api/login")
    def login(body: LoginRequest, request: Request) -> dict[str, str]:
        client = request.client.host if request.client else "unknown"
        # The second limit covers all callers together, so changing the address does not help an attacker.
        if not limiter.allow(f"login:{client}", cfg.logins_per_minute) or not limiter.allow("login", 30):
            raise HTTPException(429, "Too many login attempts. Wait a minute.")
        if not cfg.login_enabled:
            raise HTTPException(503, "Login is not set up on this server.")
        password_ok = check_password(body.password, cfg.password_hash)
        if not (password_ok and body.username == cfg.username):
            raise HTTPException(401, "Wrong username or password.")
        return {"token": create_token(body.username, cfg.jwt_secret)}

    @app.post("/api/cases/{case_id}/actions")
    def act(case_id: str, body: ActionRequest, db: Db, user: User) -> dict[str, Any]:
        case = get_case(db, case_id, lock=True)
        allowed, new_status = ACTIONS[body.action]
        if case.status not in allowed:
            raise HTTPException(409, f"Cannot {body.action} a case that is {case.status}.")
        change = f"{case.status} -> {new_status}" + (f": {body.reason}" if body.reason else "")
        case.status = new_status
        db.add(AuditEntry(case_id=case.id, actor=user, action=body.action, detail=change[:200]))
        db.commit()
        return details(case)

    @app.post("/api/cases/{case_id}/notes", status_code=201)
    def add_note(case_id: str, body: NoteRequest, db: Db, user: User) -> dict[str, Any]:
        case = get_case(db, case_id)
        db.add(Note(case_id=case.id, author=user, text=body.text))
        db.add(AuditEntry(case_id=case.id, actor=user, action="note", detail="Note added"))
        db.commit()
        db.expire_all()
        return details(case)

    app.include_router(draft_routes(engine, cfg, limiter, get_db, get_user, details, model))
    return app
