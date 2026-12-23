"""Valkey state for authentication: logged-out sessions and failed-login counters."""

import logging
import time

import redis.asyncio as aioredis
from redis.exceptions import RedisError

from app.core.config import settings

_redis = aioredis.from_url(
    settings.REDIS_URL,
    decode_responses=True,
    # Against a hosted Valkey a TLS connect takes ~1 s, a command ~100 ms and the odd one
    # up to ~1 s. The old 0.25 s limits always timed out, silently switching the login
    # limiter off.
    socket_connect_timeout=3.0,
    socket_timeout=2.5,
    health_check_interval=30,
)
log = logging.getLogger(__name__)
_REDIS_COOLDOWN_SECONDS = 30.0
_redis_down_until = 0.0

WINDOW_SECONDS = 15 * 60
# Per account and address, so one person guessing cannot lock the owner out elsewhere.
MAX_FAILURES_PER_ACCOUNT = 10
# Far above a whole school signing in from one campus address; only failures accumulate.
MAX_FAILURES_PER_IP = 300


async def revoke_session(session_id: str, ttl_seconds: int) -> None:
    """Record a revoked session ID in Redis, failing open if Redis is unreachable."""
    global _redis_down_until
    if time.monotonic() < _redis_down_until:
        return
    try:
        await _redis.set(f"auth:revoked:{session_id}", "1", ex=max(1, ttl_seconds))
    except RedisError:
        _redis_down_until = time.monotonic() + _REDIS_COOLDOWN_SECONDS
        log.warning("Session revocation unavailable", exc_info=True)


async def is_session_revoked(session_id: str) -> bool:
    """Check whether a session ID was revoked, failing open if Redis is unreachable."""
    global _redis_down_until
    if time.monotonic() < _redis_down_until:
        return False
    try:
        return bool(await _redis.exists(f"auth:revoked:{session_id}"))
    except RedisError:
        _redis_down_until = time.monotonic() + _REDIS_COOLDOWN_SECONDS
        log.warning("Session revocation check unavailable", exc_info=True)
        return False


def _keys(email: str, ip: str) -> tuple[str, str]:
    return f"auth:fail:{email.lower()}:{ip}", f"auth:fail-ip:{ip}"


async def register_login_attempt(email: str, ip: str) -> bool:
    """Count an attempt before checking the password. False means too many."""
    global _redis_down_until
    if time.monotonic() < _redis_down_until:
        return True
    allowed = True
    try:
        for key, limit in zip(_keys(email, ip), (MAX_FAILURES_PER_ACCOUNT, MAX_FAILURES_PER_IP)):
            count = await _redis.incr(key)
            if count == 1:
                await _redis.expire(key, WINDOW_SECONDS)
            allowed = allowed and count <= limit
    except RedisError:
        _redis_down_until = time.monotonic() + _REDIS_COOLDOWN_SECONDS
        log.warning("Login rate limit unavailable", exc_info=True)
        return True
    return allowed


async def clear_login_attempt(email: str, ip: str) -> None:
    """A successful sign-in does not count against anyone."""
    global _redis_down_until
    if time.monotonic() < _redis_down_until:
        return
    account_key, ip_key = _keys(email, ip)
    try:
        await _redis.delete(account_key)
        await _redis.decr(ip_key)
    except RedisError:
        _redis_down_until = time.monotonic() + _REDIS_COOLDOWN_SECONDS
        log.warning("Login rate limit unavailable", exc_info=True)
