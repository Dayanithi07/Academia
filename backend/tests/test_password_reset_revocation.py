"""Tests for per-user session revocation on password reset (P0-6)."""

import asyncio
import time
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials
from jose import jwt
from redis.exceptions import RedisError

from app.core.config import settings
from app.core.security import create_access_token, hash_password
from app.dependencies.auth import _user_status_cache, get_current_user
from app.repositories.user_repo import UserRepository
from app.services import email_service, session_store
from app.services.auth_service import AuthService, _create_refresh_token


class _FakeRedis:
    def __init__(self) -> None:
        self.store: dict[str, str] = {}
        self.ttls: dict[str, int] = {}

    async def set(self, key: str, value: str, ex: int | None = None) -> bool:
        self.store[key] = value
        if ex is not None:
            self.ttls[key] = ex
        return True

    async def get(self, key: str) -> str | None:
        return self.store.get(key)

    async def exists(self, key: str) -> int:
        return 1 if key in self.store else 0


class _FailingRedis:
    async def set(self, *args, **kwargs):
        raise RedisError("connection refused")

    async def get(self, *args, **kwargs):
        raise RedisError("connection refused")

    async def exists(self, *args, **kwargs):
        raise RedisError("connection refused")


@pytest.fixture(autouse=True)
def _reset_state(monkeypatch):
    _user_status_cache.clear()
    session_store._password_changed_mem.clear()
    monkeypatch.setattr(session_store, "_redis_down_until", 0.0)
    yield
    _user_status_cache.clear()
    session_store._password_changed_mem.clear()


def test_tokens_include_iat_claim():
    uid = str(uuid4())
    school_id = str(uuid4())
    access = create_access_token(uid, "Student", school_id)
    refresh = _create_refresh_token(uid, "sid-123")

    access_claims = jwt.decode(access, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    refresh_claims = jwt.decode(refresh, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])

    assert isinstance(access_claims.get("iat"), (int, float))
    assert isinstance(refresh_claims.get("iat"), (int, float))


def test_session_store_password_changed_at_redis_and_fallback(monkeypatch):
    uid = str(uuid4())
    fake_redis = _FakeRedis()
    monkeypatch.setattr(session_store, "_redis", fake_redis)

    ts = asyncio.run(session_store.set_password_changed_at(uid, changed_at=1700000000.5))
    assert ts == 1700000000.5
    assert fake_redis.ttls[f"auth:pwd_changed:{uid}"] == settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400
    assert asyncio.run(session_store.get_password_changed_at(uid)) == 1700000000.5

    # Now simulate Redis outage: should trip 30s cooldown and fall back to memory.
    uid2 = str(uuid4())
    monkeypatch.setattr(session_store, "_redis", _FailingRedis())
    ts2 = asyncio.run(session_store.set_password_changed_at(uid2, changed_at=1700000100.25))
    assert ts2 == 1700000100.25
    assert session_store._redis_down_until > time.monotonic()
    assert asyncio.run(session_store.get_password_changed_at(uid2)) == 1700000100.25


def test_reset_password_revokes_prior_access_and_refresh_tokens(monkeypatch):
    fake_redis = _FakeRedis()
    monkeypatch.setattr(session_store, "_redis", fake_redis)

    user_id = uuid4()
    school_id = uuid4()
    other_user_id = uuid4()
    user = SimpleNamespace(
        id=user_id,
        school_id=school_id,
        role="Teacher",
        status="Active",
        name="Test Teacher",
        password_hash=hash_password("OldPass123!"),
    )

    async def fake_consume_reset_token(token: str):
        return str(user_id) if token == "valid-reset-token" else None

    async def fake_get_by_id(self, uid):
        if uid == user_id:
            return user
        if uid == other_user_id:
            return SimpleNamespace(
                id=other_user_id,
                school_id=school_id,
                role="Teacher",
                status="Active",
                name="Other Teacher",
            )
        return None

    async def fake_save(self, u):
        return u

    monkeypatch.setattr(email_service, "consume_reset_token", fake_consume_reset_token)
    monkeypatch.setattr(UserRepository, "get_by_id", fake_get_by_id)
    monkeypatch.setattr(UserRepository, "save", fake_save)

    # Issue tokens BEFORE password reset.
    old_access = create_access_token(str(user_id), "Teacher", str(school_id))
    old_refresh = _create_refresh_token(str(user_id), "sid-old")
    other_access = create_access_token(str(other_user_id), "Teacher", str(school_id))

    # Populate _user_status_cache to verify password reset bypasses/evicts cached status.
    _user_status_cache[str(user_id)] = ("Active", "Teacher", str(school_id), time.monotonic() + 60.0)

    # Reset password.
    svc = AuthService(db=object())
    asyncio.run(svc.reset_password("valid-reset-token", "NewStrongPass456!"))

    assert str(user_id) not in _user_status_cache

    # Old access token must be rejected even if cache is warm.
    _user_status_cache[str(user_id)] = ("Active", "Teacher", str(school_id), time.monotonic() + 60.0)
    with pytest.raises(HTTPException) as access_exc:
        asyncio.run(
            get_current_user(
                credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials=old_access),
                db=object(),
            )
        )
    assert access_exc.value.status_code == 401

    # Old refresh token must be rejected.
    with pytest.raises(HTTPException) as refresh_exc:
        asyncio.run(svc.refresh(old_refresh))
    assert refresh_exc.value.status_code == 401

    # Another user's token must remain valid (per-user isolation).
    other_current = asyncio.run(
        get_current_user(
            credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials=other_access),
            db=object(),
        )
    )
    assert other_current.user_id == str(other_user_id)

    # Tokens issued AFTER password reset must be accepted.
    new_access = create_access_token(str(user_id), "Teacher", str(school_id))
    new_refresh = _create_refresh_token(str(user_id), "sid-new")

    current = asyncio.run(
        get_current_user(
            credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials=new_access),
            db=object(),
        )
    )
    assert current.user_id == str(user_id)

    refreshed, next_refresh = asyncio.run(svc.refresh(new_refresh))
    assert refreshed.user_id == str(user_id)
    assert isinstance(next_refresh, str) and len(next_refresh) > 0


def test_legacy_tokens_without_iat_rejected_after_password_reset(monkeypatch):
    fake_redis = _FakeRedis()
    monkeypatch.setattr(session_store, "_redis", fake_redis)

    user_id = str(uuid4())
    school_id = str(uuid4())
    exp = datetime.now(timezone.utc) + timedelta(minutes=10)

    legacy_access = jwt.encode(
        {"sub": user_id, "role": "Student", "school_id": school_id, "exp": exp},
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )
    legacy_refresh = jwt.encode(
        {"sub": user_id, "sid": "sid-legacy", "type": "refresh", "exp": exp},
        settings.JWT_SECRET_KEY,
        algorithm=settings.JWT_ALGORITHM,
    )

    asyncio.run(session_store.set_password_changed_at(user_id))

    with pytest.raises(HTTPException) as access_exc:
        asyncio.run(
            get_current_user(
                credentials=HTTPAuthorizationCredentials(scheme="Bearer", credentials=legacy_access),
                db=None,
            )
        )
    assert access_exc.value.status_code == 401

    svc = AuthService(db=object())
    with pytest.raises(HTTPException) as refresh_exc:
        asyncio.run(svc.refresh(legacy_refresh))
    assert refresh_exc.value.status_code == 401
