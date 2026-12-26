"""Tests for P0-2 Valkey outage policy (stricter in-memory throttling & privileged fail-closed)."""

import asyncio
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from redis.exceptions import RedisError

from app.core.security import create_access_token
from app.dependencies.auth import get_current_user
from app.services import session_store
from app.services.auth_service import AuthService, _create_refresh_token


class _BrokenRedis:
    async def incr(self, *a, **k):
        raise RedisError("valkey down")

    async def expire(self, *a, **k):
        raise RedisError("valkey down")

    async def delete(self, *a, **k):
        raise RedisError("valkey down")

    async def decr(self, *a, **k):
        raise RedisError("valkey down")

    async def set(self, *a, **k):
        raise RedisError("valkey down")

    async def get(self, *a, **k):
        raise RedisError("valkey down")

    async def exists(self, *a, **k):
        raise RedisError("valkey down")


@pytest.fixture
def down_redis(monkeypatch):
    monkeypatch.setattr(session_store, "_redis", _BrokenRedis())
    monkeypatch.setattr(session_store, "_redis_down_until", 0.0)
    session_store._login_mem_counters.clear()
    session_store._revoked_mem.clear()
    session_store._password_changed_mem.clear()


def test_login_rate_limiter_throttles_in_memory_when_valkey_down(down_redis):
    async def go():
        results = [
            await session_store.register_login_attempt("user@school.edu.in", "1.2.3.4")
            for _ in range(session_store.MAX_FAILURES_PER_ACCOUNT_DEGRADED + 1)
        ]
        return results

    res = asyncio.run(go())
    assert res[: session_store.MAX_FAILURES_PER_ACCOUNT_DEGRADED] == [True] * session_store.MAX_FAILURES_PER_ACCOUNT_DEGRADED
    assert res[-1] is False


def test_privileged_roles_fail_closed_and_students_fail_open_when_valkey_down(down_redis):
    admin_id = uuid4()
    student_id = uuid4()
    school_id = uuid4()

    class _FakeUsers:
        def __init__(self, role: str, uid):
            self.user = SimpleNamespace(
                id=uid, role=role, school_id=school_id, school_name="DPA", name="Test User", status="Active"
            )

        async def get_by_id(self, uid):
            return self.user

    def make_svc(role: str, uid):
        svc = AuthService(db=object())
        svc.users = _FakeUsers(role, uid)
        return svc

    admin_refresh = _create_refresh_token(str(admin_id), "sid-admin")
    student_refresh = _create_refresh_token(str(student_id), "sid-student")

    # Admin refresh fails closed (503) when Valkey is unreachable
    with pytest.raises(HTTPException) as exc:
        asyncio.run(make_svc("Admin", admin_id).refresh(admin_refresh))
    assert exc.value.status_code == 503

    # Admin access token check fails closed (503)
    admin_access = create_access_token(str(admin_id), "Admin", str(school_id))
    with pytest.raises(HTTPException) as exc2:
        asyncio.run(
            get_current_user(
                credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials=admin_access),
                db=None,
            )
        )
    assert exc2.value.status_code == 503

    # Student refresh fails open when Valkey is down (unless revoked in-memory)
    tok, _ = asyncio.run(make_svc("Student", student_id).refresh(student_refresh))
    assert tok.role == "Student"

    # In-process revocation still blocks Student even while Valkey is down
    asyncio.run(session_store.revoke_session("sid-student", 600))
    with pytest.raises(HTTPException) as exc3:
        asyncio.run(make_svc("Student", student_id).refresh(student_refresh))
    assert exc3.value.status_code == 401
