"""Acceptance tests A10 and A12."""

import json
import subprocess
import sys
from collections.abc import Iterator
from pathlib import Path

import lightgbm as lgb
import numpy as np
import pytest
from fastapi.testclient import TestClient

from muletrace.features import ALL_FEATURES
from server.app import create_app
from server.security import hash_password
from server.settings import Settings, database_url

PASSWORD = "only-for-tests"


def fake_case(number: int) -> dict:
    transaction = {
        "tx_id": f"tx{number}", "time": "2022-09-09T10:00:00Z", "source": "1_A", "target": "2_B", "amount_usd": 100.0,
        "currency": "Euro", "payment_format": "ACH", "flagged": True, "risk": 0.5, "reasons": [],
    }  # fmt: skip
    return {
        "id": f"MT-{number:04d}", "risk": 0.5 - number / 100, "flagged_count": 1, "total_usd": 100.0,
        "first_time": "2022-09-09T10:00:00Z", "last_time": "2022-09-09T10:00:00Z", "reasons": [],
        "accounts": [{"id": "1_A", "role": "source"}, {"id": "2_B", "role": "destination"}],
        "transactions": [transaction],
    }  # fmt: skip


@pytest.fixture(scope="module")
def bundle(tmp_path_factory: pytest.TempPathFactory) -> Path:
    folder = tmp_path_factory.mktemp("bundle")
    (folder / "cases.json").write_text(json.dumps({"cases": [fake_case(i) for i in range(1, 4)]}), encoding="utf-8")
    rng = np.random.default_rng(0)
    x = rng.random((500, len(ALL_FEATURES)))
    data = lgb.Dataset(x, (x[:, 0] > 0.8).astype(int), feature_name=ALL_FEATURES)
    lgb.train({"objective": "binary", "verbosity": -1}, data, 5).save_model(str(folder / "model.txt"))
    info = {"model": "lgbm_graph", "features": ALL_FEATURES, "calibration": {"slope": 1.0, "intercept": 0.0}}
    (folder / "model_info.json").write_text(json.dumps(info), encoding="utf-8")
    return folder


@pytest.fixture(scope="module")
def password_hash() -> str:
    return hash_password(PASSWORD)


@pytest.fixture
def settings(bundle: Path, tmp_path: Path, password_hash: str) -> Settings:
    return Settings(
        database_url=f"sqlite:///{(tmp_path / 'test.db').as_posix()}",
        jwt_secret="t" * 40,
        password_hash=password_hash,
        bundle_dir=bundle,
    )


@pytest.fixture
def client(settings: Settings) -> Iterator[TestClient]:
    with TestClient(create_app(settings), raise_server_exceptions=False) as c:
        yield c


@pytest.fixture
def headers(client: TestClient) -> dict[str, str]:
    reply = client.post("/api/login", json={"username": "investigator", "password": PASSWORD})
    return {"Authorization": f"Bearer {reply.json()['token']}"}


def test_reading_needs_no_login(client: TestClient) -> None:
    body = client.get("/api/cases?limit=2").json()
    assert body["total"] == 3 and [c["id"] for c in body["cases"]] == ["MT-0001", "MT-0002"]
    details = client.get("/api/cases/MT-0001").json()
    trail = body["cases"][0]["trail"]
    assert trail == [[t["source"], t["target"], t["flagged"]] for t in details["transactions"]]
    assert details["transactions"][0]["amount_usd"] == 100.0
    assert client.get("/api/cases?status=escalated").json()["total"] == 0


@pytest.mark.parametrize("url", ["/api/cases?limit=0", "/api/cases?limit=9999", "/api/cases?status=bad"])
def test_bad_queries_are_rejected(client: TestClient, url: str) -> None:
    assert client.get(url).status_code == 422


def test_writing_needs_login(client: TestClient) -> None:
    for path, body in [("actions", {"action": "open"}), ("notes", {"text": "x"})]:
        assert client.post(f"/api/cases/MT-0001/{path}", json=body).status_code == 401
        bad = {"Authorization": "Bearer nonsense"}
        assert client.post(f"/api/cases/MT-0001/{path}", json=body, headers=bad).status_code == 401
    assert client.get("/api/cases/MT-0001").json()["status"] == "new"


def test_actions_notes_and_audit_log(client: TestClient, headers: dict[str, str]) -> None:
    url = "/api/cases/MT-0001"
    assert client.post(f"{url}/actions", json={"action": "escalate"}, headers=headers).status_code == 409
    assert client.post(f"{url}/actions", json={"action": "open"}, headers=headers).json()["status"] == "open"
    reply = client.post(f"{url}/notes", json={"text": " <b>check</b> "}, headers=headers)
    assert reply.status_code == 201 and reply.json()["notes"][0]["text"] == "<b>check</b>"
    client.post(f"{url}/actions", json={"action": "escalate", "reason": "fast pass-through"}, headers=headers)
    audit = client.get(url).json()["audit"]
    assert [a["action"] for a in audit] == ["open", "note", "escalate"]
    assert audit[-1]["detail"] == "open -> escalated: fast pass-through" and audit[-1]["actor"] == "investigator"


def test_invalid_bodies_are_rejected(client: TestClient, headers: dict[str, str]) -> None:
    url = "/api/cases/MT-0001"
    assert client.post(f"{url}/actions", json={"action": "delete"}, headers=headers).status_code == 422
    assert client.post(f"{url}/notes", json={"text": "   "}, headers=headers).status_code == 422
    assert client.post(f"{url}/notes", json={"text": "x" * 2001}, headers=headers).status_code == 422
    assert client.post(f"{url}/notes", json={"text": "x", "author": "boss"}, headers=headers).status_code == 422
    assert client.post(f"{url}/notes", json={"text": "x" * 70_000}, headers=headers).status_code == 413
    assert client.post("/api/cases/none/notes", json={"text": "x"}, headers=headers).status_code == 404


def test_wrong_password_then_rate_limit(client: TestClient) -> None:
    codes = [
        client.post("/api/login", json={"username": "investigator", "password": "wrong"}).status_code for _ in range(6)
    ]
    assert codes == [401] * 5 + [429]


def test_general_rate_limit(settings: Settings) -> None:
    settings.requests_per_minute = 3
    with TestClient(create_app(settings)) as c:
        assert [c.get("/api/health").status_code for _ in range(4)] == [200, 200, 200, 429]


def test_login_is_off_without_secrets(settings: Settings) -> None:
    settings.jwt_secret = ""
    with TestClient(create_app(settings)) as c:
        assert c.get("/api/health").json()["login_enabled"] is False
        assert c.post("/api/login", json={"username": "a", "password": "b"}).status_code == 503


def test_errors_do_not_leak_details(settings: Settings, tmp_path: Path) -> None:
    broken = tmp_path / "broken"
    broken.mkdir()
    (broken / "results.json").write_text("secret path {", encoding="utf-8")
    settings.bundle_dir = broken
    with TestClient(create_app(settings), raise_server_exceptions=False) as c:
        reply = c.get("/api/results")
    assert reply.status_code == 500
    assert reply.json()["detail"].startswith("Server error. Reference:") and "JSON" not in reply.text


def test_score_validates_features(client: TestClient) -> None:
    features: dict[str, float | None] = dict.fromkeys(ALL_FEATURES, 0.9)
    features["src_pass_ratio"] = None
    body = client.post("/api/score", json={"features": features}).json()
    assert 0 < body["risk"] < 1 and body["reasons"]
    assert client.post("/api/score", json={"features": {"hour": 1}}).status_code == 422
    assert client.post("/api/score", json={"features": features | {"hour": 1e300}}).status_code == 422


def test_work_survives_a_restart(settings: Settings, client: TestClient, headers: dict[str, str]) -> None:
    client.post("/api/cases/MT-0002/actions", json={"action": "open"}, headers=headers)
    with TestClient(create_app(settings)) as c:
        assert c.get("/api/cases/MT-0002").json()["status"] == "open"


def test_neon_address_gets_the_driver() -> None:
    assert database_url("postgresql://u@h/db") == "postgresql+psycopg://u@h/db"


def test_server_does_not_import_training_libraries() -> None:
    heavy = ("torch", "pyspark", "mlflow", "numba", "duckdb")
    code = f"import sys, server.app; print([m for m in {heavy} if m in sys.modules])"
    root = Path(__file__).resolve().parent.parent
    out = subprocess.run([sys.executable, "-c", code], cwd=root, capture_output=True, text=True, check=True)
    assert out.stdout.strip() == "[]"
