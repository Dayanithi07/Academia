"""Password reset, request ids, readiness, HSTS, input limits and pagination headers."""

import time
from datetime import datetime, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import settings
from app.core.security import verify_password
from app.db.database import get_db
from app.dependencies.auth import CurrentUser, get_current_user
from app.main import app
from app.repositories.user_repo import UserRepository
from app.schemas.admin import BulkImportRequest
from app.schemas.exam import AutosaveRequest, ExamCreate
from app.schemas.paper import QuestionCreate
from app.services import email_service, session_store
from app.services.audit_service import AuditService

GENERIC = "If an account exists for that email, a reset link has been sent."


class FakeValkey:
    def __init__(self):
        self.data = {}

    async def setex(self, key, ttl, value):
        self.data[key] = value

    async def getdel(self, key):
        return self.data.pop(key, None)


@pytest.fixture
def reset_env(monkeypatch):
    session_store._otp_mem_counters.clear()
    email_service._reset_mem_store.clear()
    valkey = FakeValkey()
    monkeypatch.setattr(email_service, "_get_redis", lambda: valkey)
    sent = []

    async def fake_send(email, token):
        sent.append((email, token))

    monkeypatch.setattr(email_service, "send_password_reset_email", fake_send)
    # The limiter would otherwise talk to the real Valkey.
    monkeypatch.setattr(session_store, "_redis_down_until", time.monotonic() + 3600)

    user = SimpleNamespace(
        id=uuid4(), name="Asha", email="asha@school.in", role="Teacher",
        school_id=uuid4(), status="Active", password_hash="old",
    )
    audits, saved = [], []

    async def get_by_email(self, email):
        return user if email.lower() == user.email else None

    async def get_by_id(self, uid):
        return user if uid == user.id else None

    async def save(self, obj):
        saved.append(obj)
        return obj

    async def audit(self, **kw):
        audits.append(kw)

    async def override_db():
        yield None

    monkeypatch.setattr(UserRepository, "get_by_email", get_by_email)
    monkeypatch.setattr(UserRepository, "get_by_id", get_by_id)
    monkeypatch.setattr(UserRepository, "save", save)
    monkeypatch.setattr(AuditService, "record", audit)
    app.dependency_overrides[get_db] = override_db
    yield SimpleNamespace(user=user, sent=sent, audits=audits, saved=saved, valkey=valkey)
    app.dependency_overrides.pop(get_db, None)
    session_store._otp_mem_counters.clear()
    email_service._reset_mem_store.clear()


def _forgot(client, email):
    return client.post("/api/v1/auth/forgot-password", json={"email": email})


def test_forgot_password_is_identical_for_known_and_unknown_email(reset_env):
    client = TestClient(app)
    known, unknown = _forgot(client, "asha@school.in"), _forgot(client, "nobody@school.in")
    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json() == {"detail": GENERIC}
    assert [e for e, _ in reset_env.sent] == ["asha@school.in"]


def test_forgot_password_ignores_suspended_accounts(reset_env):
    reset_env.user.status = "Suspended"
    assert _forgot(TestClient(app), "asha@school.in").json() == {"detail": GENERIC}
    assert reset_env.sent == []


def test_forgot_password_is_rate_limited_per_email(reset_env):
    client = TestClient(app)
    codes = [_forgot(client, "asha@school.in").status_code for _ in range(7)]
    assert codes[:5] == [200] * 5
    assert codes[5] == 429


def test_only_a_hash_of_the_token_is_stored(reset_env):
    client = TestClient(app)
    _forgot(client, "asha@school.in")
    token = reset_env.sent[0][1]
    assert all(token not in key for key in reset_env.valkey.data)
    assert email_service.reset_link(token).endswith(f"/reset-password?token={token}")


def test_reset_password_updates_hash_audits_and_is_single_use(reset_env):
    client = TestClient(app)
    _forgot(client, "asha@school.in")
    token = reset_env.sent[0][1]
    res = client.post("/api/v1/auth/reset-password", json={"token": token, "password": "Newpass123"})
    assert res.status_code == 200
    assert verify_password("Newpass123", reset_env.user.password_hash)
    assert reset_env.audits[0]["action"] == "auth.password_reset"
    again = client.post("/api/v1/auth/reset-password", json={"token": token, "password": "Another123"})
    assert again.status_code == 400
    assert "invalid or has expired" in again.json()["detail"]


def test_reset_password_rejects_unknown_and_expired_tokens_alike(reset_env, monkeypatch):
    client = TestClient(app)
    body = {"token": "x" * 43, "password": "Newpass123"}
    unknown = client.post("/api/v1/auth/reset-password", json=body)
    # Expired: the in-memory fallback entry is past its deadline.
    token = "e" * 43
    email_service._reset_mem_store[email_service._reset_key(token)] = (str(reset_env.user.id), time.monotonic() - 1)
    monkeypatch.setattr(email_service, "_get_redis", lambda: (_ for _ in ()).throw(email_service.RedisError("down")))
    expired = client.post("/api/v1/auth/reset-password", json={"token": token, "password": "Newpass123"})
    assert unknown.status_code == expired.status_code == 400
    assert unknown.json() == expired.json()
    assert reset_env.saved == []


def test_reset_password_validates_strength_and_keeps_token(reset_env):
    client = TestClient(app)
    _forgot(client, "asha@school.in")
    token = reset_env.sent[0][1]
    weak = client.post("/api/v1/auth/reset-password", json={"token": token, "password": "short"})
    assert weak.status_code == 422
    ok = client.post("/api/v1/auth/reset-password", json={"token": token, "password": "Newpass123"})
    assert ok.status_code == 200


def test_request_id_is_echoed_or_generated():
    client = TestClient(app)
    assert client.get("/health", headers={"X-Request-ID": "abc-123"}).headers["X-Request-ID"] == "abc-123"
    generated = client.get("/health", headers={"X-Request-ID": "bad id with spaces!"}).headers["X-Request-ID"]
    assert generated != "bad id with spaces!" and len(generated) == 32


def test_unhandled_error_returns_request_id_in_body():
    async def boom():
        raise RuntimeError("secret detail")

    app.add_api_route("/__boom", boom)
    try:
        res = TestClient(app, raise_server_exceptions=False).get("/__boom", headers={"X-Request-ID": "rid-9"})
    finally:
        app.router.routes.pop()
    assert res.status_code == 500
    assert res.json() == {"detail": "Internal server error", "request_id": "rid-9"}
    assert res.headers["X-Request-ID"] == "rid-9"


def test_request_log_line_has_no_secrets(caplog):
    caplog.set_level("INFO", logger="app.request")
    app_log = __import__("logging").getLogger("app.request")
    app_log.propagate = True
    try:
        TestClient(app).get("/health", headers={"Authorization": "Bearer not.a.jwt"})
    finally:
        app_log.propagate = False
    line = caplog.records[-1].getMessage()
    assert "method=GET path=/health status=200" in line and "request_id=" in line
    assert "not.a.jwt" not in line


@pytest.mark.parametrize(
    "db_ok,valkey_ok,code",
    [(True, True, 200), (False, True, 503), (True, False, 503)],
)
def test_ready_reports_each_dependency(monkeypatch, db_ok, valkey_ok, code):
    import app.main as main

    async def ok():
        return None

    async def bad():
        raise ConnectionError("down")

    monkeypatch.setattr(main, "_check_database", ok if db_ok else bad)
    monkeypatch.setattr(main, "_check_valkey", ok if valkey_ok else bad)
    res = TestClient(app).get("/ready")
    assert res.status_code == code
    assert res.json()["database"] == ("ok" if db_ok else "unavailable")
    assert res.json()["valkey"] == ("ok" if valkey_ok else "unavailable")


def test_ready_times_out_slow_dependency(monkeypatch):
    import asyncio

    import app.main as main

    async def slow():
        await asyncio.sleep(5)

    async def ok():
        return None

    monkeypatch.setattr(main, "_READY_TIMEOUT_SECONDS", 0.05)
    monkeypatch.setattr(main, "_check_database", slow)
    monkeypatch.setattr(main, "_check_valkey", ok)
    assert TestClient(app).get("/ready").status_code == 503


def test_hsts_only_in_production(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")
    client = TestClient(app)
    assert "Strict-Transport-Security" not in client.get("/health").headers
    monkeypatch.setattr(settings, "ENVIRONMENT", "production")
    assert "max-age" in client.get("/health").headers["Strict-Transport-Security"]


def test_schema_limits_reject_oversized_input():
    base = dict(board="CBSE", class_level=10, subject="Maths", chapter="c", topic="t", marks=2, difficulty="Easy")
    with pytest.raises(ValidationError):
        QuestionCreate(stem="x" * 5001, **base)
    with pytest.raises(ValidationError):
        QuestionCreate(stem="valid stem", **{**base, "chapter": "c" * 256})
    with pytest.raises(ValidationError):
        ExamCreate(title="Unit test", class_level=10, subject="Maths", duration_minutes=60,
                   total_marks=50, question_ids=[uuid4() for _ in range(501)])
    with pytest.raises(ValidationError):
        AutosaveRequest(attempt_id=uuid4(), answers={str(i): "a" for i in range(501)})
    with pytest.raises(ValidationError):
        BulkImportRequest(csv_text="x" * 1_000_001)
    QuestionCreate(stem="x" * 5000, **base)


@pytest.fixture
def admin_users(monkeypatch):
    users = [
        SimpleNamespace(
            id=uuid4(), name=f"User {i}", email=f"u{i}@s.in", school_id=uuid4(), school_name="S",
            role="Student", status="Active", last_login=None, created_at=datetime.now(timezone.utc),
        )
        for i in range(5)
    ]

    async def list_all(self, limit=100, offset=0):
        return users[offset : offset + limit]

    async def count(self):
        return len(users)

    async def override_db():
        yield None

    async def override_admin():
        return CurrentUser(user_id=str(uuid4()), role="Admin", school_id=str(uuid4()))

    monkeypatch.setattr(UserRepository, "list_all", list_all)
    monkeypatch.setattr(UserRepository, "count", count)
    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = override_admin
    yield
    app.dependency_overrides.pop(get_db, None)
    app.dependency_overrides.pop(get_current_user, None)


def test_admin_users_pages_and_reports_total(admin_users):
    client = TestClient(app)
    res = client.get("/api/v1/admin/users?limit=2&offset=1")
    assert res.status_code == 200
    assert len(res.json()) == 2
    assert res.headers["X-Total-Count"] == "5"
    assert len(client.get("/api/v1/admin/users").json()) == 5


def test_admin_users_rejects_out_of_range_paging(admin_users):
    client = TestClient(app)
    assert client.get("/api/v1/admin/users?limit=1001").status_code == 422
    assert client.get("/api/v1/admin/users?limit=0").status_code == 422
    assert client.get("/api/v1/admin/users?offset=-1").status_code == 422


def test_sliced_loads_once_and_counts_everything():
    import asyncio

    from app.api.v1.pagination import Page, sliced

    calls = []

    async def load_all():
        calls.append(1)
        return list(range(10))

    load, count = sliced(load_all, Page(limit=3, offset=4))
    assert asyncio.run(load()) == [4, 5, 6]
    assert asyncio.run(count()) == 10
    assert len(calls) == 1
