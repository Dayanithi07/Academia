"""Tests for neutral security notices on /auth/send-otp when user or request already exists."""

from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app.api.v1.endpoints import registration
from app.db.database import get_db
from app.main import app


class _FakeResult:
    def __init__(self, item):
        self._item = item

    def scalar_one_or_none(self):
        return self._item


class _FakeDB:
    def __init__(self, results):
        self._results = list(results)

    async def execute(self, _stmt):
        item = self._results.pop(0) if self._results else None
        return _FakeResult(item)


@pytest.fixture
def _override_db():
    yield
    app.dependency_overrides.clear()


def test_send_otp_existing_user_sends_notice_without_otp(monkeypatch, _override_db):
    otp_calls = []
    notice_calls = []

    async def fake_rl(*_args, **_kwargs):
        return True

    async def fake_send_otp(email: str):
        otp_calls.append(email)

    async def fake_send_notice(email: str, *, pending_approval: bool = False):
        notice_calls.append((email, pending_approval))

    monkeypatch.setattr(registration, "check_otp_rate_limit", fake_rl)
    monkeypatch.setattr(registration, "send_otp_email", fake_send_otp)
    monkeypatch.setattr(registration, "send_registration_notice_email", fake_send_notice)

    fake_user = SimpleNamespace(email="teacher@dpa.edu.in")
    app.dependency_overrides[get_db] = lambda: _FakeDB([fake_user])

    res = TestClient(app).post("/api/v1/auth/send-otp", json={"email": "Teacher@dpa.edu.in"})
    assert res.status_code == 200
    assert res.json() == {"status": "otp_sent"}
    assert otp_calls == []
    assert notice_calls == [("teacher@dpa.edu.in", False)]


def test_send_otp_pending_request_sends_pending_notice_without_otp(monkeypatch, _override_db):
    otp_calls = []
    notice_calls = []

    async def fake_rl(*_args, **_kwargs):
        return True

    async def fake_send_otp(email: str):
        otp_calls.append(email)

    async def fake_send_notice(email: str, *, pending_approval: bool = False):
        notice_calls.append((email, pending_approval))

    monkeypatch.setattr(registration, "check_otp_rate_limit", fake_rl)
    monkeypatch.setattr(registration, "send_otp_email", fake_send_otp)
    monkeypatch.setattr(registration, "send_registration_notice_email", fake_send_notice)

    fake_req = SimpleNamespace(email="pending@dpa.edu.in", status="Pending")
    app.dependency_overrides[get_db] = lambda: _FakeDB([None, fake_req])

    res = TestClient(app).post("/api/v1/auth/send-otp", json={"email": "pending@dpa.edu.in"})
    assert res.status_code == 200
    assert res.json() == {"status": "otp_sent"}
    assert otp_calls == []
    assert notice_calls == [("pending@dpa.edu.in", True)]


def test_send_otp_new_email_sends_otp(monkeypatch, _override_db):
    otp_calls = []
    notice_calls = []

    async def fake_rl(*_args, **_kwargs):
        return True

    async def fake_send_otp(email: str):
        otp_calls.append(email)

    async def fake_send_notice(email: str, *, pending_approval: bool = False):
        notice_calls.append((email, pending_approval))

    monkeypatch.setattr(registration, "check_otp_rate_limit", fake_rl)
    monkeypatch.setattr(registration, "send_otp_email", fake_send_otp)
    monkeypatch.setattr(registration, "send_registration_notice_email", fake_send_notice)

    app.dependency_overrides[get_db] = lambda: _FakeDB([None, None])

    res = TestClient(app).post("/api/v1/auth/send-otp", json={"email": "new.student@dpa.edu.in"})
    assert res.status_code == 200
    assert res.json() == {"status": "otp_sent"}
    assert otp_calls == ["new.student@dpa.edu.in"]
    assert notice_calls == []
