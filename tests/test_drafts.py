"""Release 2: draft routes, permissions, approval, limits, audit log and the new table."""

import json
import logging
from collections.abc import Iterator
from dataclasses import replace
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect, text

from server.app import create_app
from server.assistant.facts import CaseFile
from server.assistant.report import template
from server.assistant.search import Library
from server.database import Base, connect
from server.settings import Settings
from tests.test_agent import FakeModel
from tests.test_api import bundle, client, fake_case, headers, password_hash, settings  # noqa: F401

URL = "/api/cases/PC-0001/drafts"


def create(c: TestClient, h: dict) -> list[dict]:
    reply = c.post(URL, headers=h)
    assert reply.status_code == 200, reply.text
    return [json.loads(line) for line in reply.text.splitlines()]


def good() -> list:
    return template(CaseFile(fake_case(1), Library()))


@pytest.fixture
def with_model(settings: Settings) -> Iterator[tuple[TestClient, FakeModel]]:  # noqa: F811
    model = FakeModel(*[good() for _ in range(9)])
    app = create_app(replace(settings, model_drafts_per_day=2, drafts_per_minute=100), model)
    with TestClient(app, raise_server_exceptions=False) as c:
        yield c, model


def test_everything_that_changes_a_draft_needs_login(client: TestClient) -> None:  # noqa: F811
    assert client.get(URL).json()["drafts"] == []
    assert client.post(URL).status_code == 401
    assert client.post(f"{URL}/1/edit", json={"claims": [good()[0].model_dump()]}).status_code == 401
    assert client.post(f"{URL}/1/decision", json={"decision": "approve"}).status_code == 401
    assert client.get("/api/cases/PC-9999/drafts").status_code == 404


def test_create_streams_progress_and_saves(client: TestClient, headers: dict) -> None:  # noqa: F811
    lines = create(client, headers)
    assert [x["step"] for x in lines[:-1]] == ["facts", "documents", "template"]
    draft = lines[-1]["draft"]
    assert (draft["version"], draft["state"], draft["origin"]) == (1, "draft", "template")
    assert "No AI model" in draft["why_template"]
    assert draft["documents"]["rbi-kyc:39"]["document"]["url"].startswith("https://")
    assert client.get(URL).json()["drafts"] == [draft]
    case = client.get("/api/cases/PC-0001").json()
    assert case["status"] == "new", "a draft never changes the case"
    assert case["audit"][-1] | {"created": ""} == {
        "actor": "investigator", "action": "draft", "detail": "Version 1: written from the template", "created": "",
    }  # fmt: skip


def test_approve_edit_approve_again(client: TestClient, headers: dict) -> None:  # noqa: F811
    claims = create(client, headers)[-1]["draft"]["claims"]
    done = client.post(f"{URL}/1/decision", json={"decision": "approve"}, headers=headers).json()
    assert (done["state"], done["decided_by"]) == ("approved", "investigator") and done["decided"]
    assert (
        client.post(f"{URL}/1/decision", json={"decision": "reject", "reason": "x"}, headers=headers).status_code == 409
    )

    claims[-1]["text"] = "The payments are synthetic. A person must check every statement."
    edited = client.post(f"{URL}/1/edit", json={"claims": claims}, headers=headers)
    assert edited.status_code == 201
    assert (edited.json()["version"], edited.json()["state"], edited.json()["decided_by"]) == (2, "draft", "")
    assert [d["state"] for d in client.get(URL).json()["drafts"]] == ["draft", "replaced"]
    # Nobody can approve a version that is not the newest one.
    assert client.post(f"{URL}/1/decision", json={"decision": "approve"}, headers=headers).status_code == 409
    assert client.post(f"{URL}/7/decision", json={"decision": "approve"}, headers=headers).status_code == 404
    assert client.post(f"{URL}/2/decision", json={"decision": "approve"}, headers=headers).status_code == 200
    actions = [a["action"] for a in client.get("/api/cases/PC-0001").json()["audit"]]
    assert actions == ["draft", "draft approve", "draft edit", "draft approve"]


def test_wrong_edit_is_refused(client: TestClient, headers: dict) -> None:  # noqa: F811
    claims = create(client, headers)[-1]["draft"]["claims"]
    assert client.post(f"{URL}/1/edit", json={"claims": claims}, headers=headers).status_code == 409
    claims[0]["text"] = claims[0]["text"].replace("100.00", "100.01")
    reply = client.post(f"{URL}/1/edit", json={"claims": claims}, headers=headers)
    assert reply.status_code == 422 and "100.01" in reply.json()["detail"]["errors"][0][0]
    assert len(client.get(URL).json()["drafts"]) == 1


def test_reject_needs_a_reason(client: TestClient, headers: dict) -> None:  # noqa: F811
    create(client, headers)
    assert client.post(f"{URL}/1/decision", json={"decision": "reject"}, headers=headers).status_code == 422
    reply = client.post(f"{URL}/1/decision", json={"decision": "reject", "reason": "Too short"}, headers=headers)
    assert (reply.json()["state"], reply.json()["reason"]) == ("rejected", "Too short")


def test_daily_cap_switches_to_the_template(with_model, password_hash: str) -> None:  # noqa: F811
    c, model = with_model
    token = c.post("/api/login", json={"username": "investigator", "password": "only-for-tests"}).json()["token"]
    h = {"Authorization": f"Bearer {token}"}
    assert c.get("/api/health").json()["assistant"] == "model"
    drafts = [create(c, h)[-1]["draft"] for _ in range(3)]
    assert [d["origin"] for d in drafts] == ["model", "model", "template"]
    assert "daily limit" in drafts[2]["why_template"] and len(model.asked) == 2


def test_rate_limit(settings: Settings) -> None:  # noqa: F811
    with TestClient(create_app(replace(settings, drafts_per_minute=2))) as c:
        token = c.post("/api/login", json={"username": "investigator", "password": "only-for-tests"}).json()["token"]
        h = {"Authorization": f"Bearer {token}"}
        assert [c.post(URL, headers=h).status_code for _ in range(3)] == [200, 200, 429]


def test_internal_errors_stay_inside(with_model, caplog) -> None:
    c, model = with_model
    model.answers = [RuntimeError("private detail")]
    token = c.post("/api/login", json={"username": "investigator", "password": "only-for-tests"}).json()["token"]
    h = {"Authorization": f"Bearer {token}"}
    with caplog.at_level(logging.ERROR):
        reply = c.post(URL, headers=h).text
    assert "private detail" not in reply and "Reference" in reply and "private detail" in caplog.text
    # The lock is free again and the next draft works.
    model.answers = [good()]
    assert create(c, h)[-1]["draft"]["origin"] == "model"


def test_release_1_database_keeps_its_rows(settings: Settings) -> None:  # noqa: F811
    engine = connect(settings.database_url)
    old = [t for name, t in Base.metadata.tables.items() if name != "drafts"]
    Base.metadata.create_all(engine, tables=old)
    with engine.begin() as db:
        db.execute(text(
            "INSERT INTO cases VALUES ('PC-0777', 'escalated', 0.9, 1, 5.0, '2022-09-09T10:00:00Z',"
            " '2022-09-09T10:00:00Z', '[]', '[]')"
        ))  # fmt: skip
        db.execute(text("INSERT INTO notes VALUES (1, 'PC-0777', 'investigator', 'old note', '2026-12-26')"))
    engine.dispose()
    with TestClient(create_app(settings)) as c:
        case = c.get("/api/cases/PC-0777").json()
        assert case["status"] == "escalated" and case["notes"][0]["text"] == "old note"
        assert c.get("/api/cases").json()["total"] == 1, "a database with rows is never filled again"
        assert c.get("/api/cases/PC-0777/drafts").json()["drafts"] == []
    assert "drafts" in inspect(connect(settings.database_url)).get_table_names()


def test_key_is_never_shown(settings: Settings) -> None:  # noqa: F811
    assert "abc-key" not in repr(replace(settings, groq_api_key="abc-key"))


def test_example_drafts_are_current(monkeypatch) -> None:
    root = Path(__file__).parents[1]
    monkeypatch.syspath_prepend(str(root / "scripts"))
    from build_example_drafts import OUT, build

    assert json.loads(OUT.read_text(encoding="utf-8")) == build()
