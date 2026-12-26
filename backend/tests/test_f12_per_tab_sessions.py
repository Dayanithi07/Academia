"""Tests for F-12: per-tab refresh cookies so two accounts stay isolated in one browser."""

from types import SimpleNamespace
from uuid import uuid4

from fastapi.testclient import TestClient

from app.core.config import settings
from app.db.database import get_admin_db, get_db
from app.main import app
from app.core.security import hash_password
from app.services import auth_service, session_store


class _FakeUsersRepo:
    def __init__(self, users_by_email: dict[str, SimpleNamespace]):
        self.by_email = users_by_email
        self.by_id = {str(u.id): u for u in users_by_email.values()}

    async def get_by_email(self, email: str):
        return self.by_email.get(email.strip().lower())

    async def get_by_id(self, user_id):
        return self.by_id.get(str(user_id))

    async def save(self, user):
        return user


def test_per_tab_sessions_isolated_on_refresh_and_logout(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "development")

    teacher = SimpleNamespace(
        id=uuid4(),
        name="Teacher Tab1",
        email="t1@school.edu",
        school_id=uuid4(),
        role="Teacher",
        status="Active",
        password_hash=hash_password("Pass#1234"),
        last_login=None,
    )
    student = SimpleNamespace(
        id=uuid4(),
        name="Student Tab2",
        email="s2@school.edu",
        school_id=teacher.school_id,
        role="Student",
        status="Active",
        password_hash=hash_password("Pass#1234"),
        last_login=None,
    )
    repo = _FakeUsersRepo({teacher.email: teacher, student.email: student})

    monkeypatch.setattr(auth_service, "UserRepository", lambda _db: repo)

    async def _allow(*_a, **_kw):
        return True

    async def _noop(*_a, **_kw):
        return None

    revoked: set[str] = set()

    async def _revoke(sid: str, _ttl: int):
        revoked.add(sid)

    async def _is_revoked(sid: str, fail_closed: bool = False):
        return sid in revoked

    monkeypatch.setattr(session_store, "register_login_attempt", _allow)
    monkeypatch.setattr(session_store, "clear_login_attempt", _noop)
    monkeypatch.setattr(session_store, "revoke_session", _revoke)
    monkeypatch.setattr(session_store, "is_session_revoked", _is_revoked)
    monkeypatch.setattr(session_store, "get_password_changed_at", _noop)

    async def _fake_db():
        yield None

    app.dependency_overrides[get_db] = _fake_db
    app.dependency_overrides[get_admin_db] = _fake_db
    try:
        client = TestClient(app)

        # Tab 1 signs in as Teacher
        r1 = client.post(
            "/api/v1/auth/login",
            json={"email": teacher.email, "password": "Pass#1234"},
            headers={"X-Academia-Tab-Id": "tab_one"},
        )
        assert r1.status_code == 200
        assert r1.json()["role"] == "Teacher"
        assert "refresh_token_tab_one" in r1.cookies

        # Tab 2 signs in as Student in the SAME browser jar
        r2 = client.post(
            "/api/v1/auth/login",
            json={"email": student.email, "password": "Pass#1234"},
            headers={"X-Academia-Tab-Id": "tab_two"},
        )
        assert r2.status_code == 200
        assert r2.json()["role"] == "Student"
        assert "refresh_token_tab_two" in r2.cookies

        # Both tabs refresh independently to their own role
        ref1 = client.post("/api/v1/auth/refresh", headers={"X-Academia-Tab-Id": "tab_one"})
        ref2 = client.post("/api/v1/auth/refresh", headers={"X-Academia-Tab-Id": "tab_two"})
        assert ref1.status_code == 200 and ref1.json()["role"] == "Teacher"
        assert ref2.status_code == 200 and ref2.json()["role"] == "Student"

        # Logging out Tab 1 does NOT log out Tab 2
        out1 = client.post("/api/v1/auth/logout", headers={"X-Academia-Tab-Id": "tab_one"})
        assert out1.status_code == 200

        ref1_after = client.post("/api/v1/auth/refresh", headers={"X-Academia-Tab-Id": "tab_one"})
        ref2_after = client.post("/api/v1/auth/refresh", headers={"X-Academia-Tab-Id": "tab_two"})
        assert ref1_after.status_code == 401
        assert ref2_after.status_code == 200 and ref2_after.json()["role"] == "Student"
    finally:
        app.dependency_overrides.clear()
