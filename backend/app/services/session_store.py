"""Valkey state for authentication: logged-out sessions and failed-login counters."""

import logging

import redis.asyncio as aioredis
from redis.exceptions import RedisError

from app.core.config import settings

_redis = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
log = logging.getLogger(__name__)

WINDOW_SECONDS = 15 * 60
# Per account and address, so one person guessing cannot lock the owner out elsewhere.
MAX_FAILURES_PER_ACCOUNT = 10
# Far above a whole school signing in from one campus address; only failures accumulate.
MAX_FAILURES_PER_IP = 300


async def revoke_session(session_id: str, ttl_seconds: int) -> None:
    await _redis.set(f"auth:revoked:{session_id}", "1", ex=max(1, ttl_seconds))


async def is_session_revoked(session_id: str) -> bool:
    return bool(await _redis.exists(f"auth:revoked:{session_id}"))


def _keys(email: str, ip: str) -> tuple[str, str]:
    return f"auth:fail:{email.lower()}:{ip}", f"auth:fail-ip:{ip}"


async def register_login_attempt(email: str, ip: str) -> bool:
    """Count an attempt before checking the password. False means too many."""
    allowed = True
    try:
        for key, limit in zip(_keys(email, ip), (MAX_FAILURES_PER_ACCOUNT, MAX_FAILURES_PER_IP)):
            count = await _redis.incr(key)
            if count == 1:
                await _redis.expire(key, WINDOW_SECONDS)
            allowed = allowed and count <= limit
    except RedisError:
        log.warning("Login rate limit unavailable", exc_info=True)
        return True
    return allowed


async def clear_login_attempt(email: str, ip: str) -> None:
    """A successful sign-in does not count against anyone."""
    account_key, ip_key = _keys(email, ip)
    try:
        await _redis.delete(account_key)
        await _redis.decr(ip_key)
    except RedisError:
        log.warning("Login rate limit unavailable", exc_info=True)
