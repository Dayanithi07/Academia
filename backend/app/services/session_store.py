"""Valkey state for authentication: logged-out sessions and failed-login counters."""

import logging
import time

import redis.asyncio as aioredis
from redis.exceptions import RedisError

from app.core.config import settings
from app.core.metrics import record_failure, set_degraded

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
# Stricter per-process limits when Valkey is unreachable (P0-2 degraded mode).
MAX_FAILURES_PER_ACCOUNT_DEGRADED = 5
MAX_FAILURES_PER_IP_DEGRADED = 100

OTP_WINDOW_SECONDS = 15 * 60
OTP_MAX_PER_EMAIL = 5
OTP_MAX_PER_IP = 25
_otp_mem_counters: dict[str, tuple[int, float]] = {}
_login_mem_counters: dict[str, tuple[int, float]] = {}
_revoked_mem: dict[str, float] = {}
_password_changed_mem: dict[str, tuple[float, float]] = {}


class SessionStoreUnavailableError(RuntimeError):
    """Raised when a fail-closed revocation check cannot reach Valkey."""


def _mark_redis_down(reason: str) -> None:
    global _redis_down_until
    _redis_down_until = time.monotonic() + _REDIS_COOLDOWN_SECONDS
    record_failure("cache_degraded", detail=reason)
    set_degraded("valkey", True)
    log.warning("%s; entering %ss degraded mode", reason, _REDIS_COOLDOWN_SECONDS, exc_info=True)


def _mem_incr(key: str, window_seconds: int, store: dict[str, tuple[int, float]] | None = None) -> int:
    target = _otp_mem_counters if store is None else store
    now = time.monotonic()
    count, expires_at = target.get(key, (0, 0.0))
    if now >= expires_at:
        count = 0
        expires_at = now + window_seconds
    count += 1
    target[key] = (count, expires_at)
    return count


def _is_mem_revoked(session_id: str) -> bool:
    exp = _revoked_mem.get(session_id)
    if exp is None:
        return False
    if time.monotonic() >= exp:
        _revoked_mem.pop(session_id, None)
        return False
    return True


async def check_otp_rate_limit(scope: str, email: str, ip: str) -> bool:
    """Rate limit OTP send/verify attempts (max 5 / 15 min per email), with in-memory fallback."""
    global _redis_down_until
    email_key = f"otp:rl:{scope}:email:{email.lower()}"
    ip_key = f"otp:rl:{scope}:ip:{ip}"
    pairs = ((email_key, OTP_MAX_PER_EMAIL), (ip_key, OTP_MAX_PER_IP))

    if time.monotonic() < _redis_down_until:
        return all(_mem_incr(k, OTP_WINDOW_SECONDS) <= lim for k, lim in pairs)

    allowed = True
    try:
        for key, limit in pairs:
            count = await _redis.incr(key)
            if count == 1:
                await _redis.expire(key, OTP_WINDOW_SECONDS)
            allowed = allowed and count <= limit
        return allowed
    except RedisError:
        _mark_redis_down("OTP rate limit Redis unavailable")
        return all(_mem_incr(k, OTP_WINDOW_SECONDS) <= lim for k, lim in pairs)


async def revoke_session(session_id: str, ttl_seconds: int) -> None:
    """Record a revoked session ID in memory and Redis."""
    ttl = max(1, ttl_seconds)
    _revoked_mem[session_id] = time.monotonic() + ttl
    if time.monotonic() < _redis_down_until:
        return
    try:
        await _redis.set(f"auth:revoked:{session_id}", "1", ex=ttl)
    except RedisError:
        _mark_redis_down("Session revocation Redis unavailable")


async def is_session_revoked(session_id: str, fail_closed: bool = False) -> bool:
    """Check whether a session ID was revoked. Fails closed for privileged roles when requested."""
    if _is_mem_revoked(session_id):
        return True
    if time.monotonic() < _redis_down_until:
        if fail_closed:
            raise SessionStoreUnavailableError("Session revocation check unavailable")
        return False
    try:
        return bool(await _redis.exists(f"auth:revoked:{session_id}"))
    except RedisError as exc:
        _mark_redis_down("Session revocation check Redis unavailable")
        if fail_closed:
            raise SessionStoreUnavailableError("Session revocation check unavailable") from exc
        return False


def _keys(email: str, ip: str) -> tuple[str, str]:
    return f"auth:fail:{email.lower()}:{ip}", f"auth:fail-ip:{ip}"


def _mem_login_allowed(email: str, ip: str) -> bool:
    account_key, ip_key = _keys(email, ip)
    acc_ok = _mem_incr(account_key, WINDOW_SECONDS, _login_mem_counters) <= MAX_FAILURES_PER_ACCOUNT_DEGRADED
    ip_ok = _mem_incr(ip_key, WINDOW_SECONDS, _login_mem_counters) <= MAX_FAILURES_PER_IP_DEGRADED
    return acc_ok and ip_ok


async def register_login_attempt(email: str, ip: str) -> bool:
    """Count an attempt before checking the password. Falls back to stricter in-memory limits if Valkey is down."""
    if time.monotonic() < _redis_down_until:
        return _mem_login_allowed(email, ip)
    allowed = True
    try:
        for key, limit in zip(_keys(email, ip), (MAX_FAILURES_PER_ACCOUNT, MAX_FAILURES_PER_IP)):
            count = await _redis.incr(key)
            if count == 1:
                await _redis.expire(key, WINDOW_SECONDS)
            allowed = allowed and count <= limit
    except RedisError:
        _mark_redis_down("Login rate limit Redis unavailable")
        return _mem_login_allowed(email, ip)
    return allowed


async def clear_login_attempt(email: str, ip: str) -> None:
    """A successful sign-in does not count against anyone."""
    account_key, ip_key = _keys(email, ip)
    _login_mem_counters.pop(account_key, None)
    if time.monotonic() < _redis_down_until:
        return
    try:
        await _redis.delete(account_key)
        await _redis.decr(ip_key)
    except RedisError:
        _mark_redis_down("Login rate limit clear Redis unavailable")


def _pwd_changed_key(user_id: str) -> str:
    return f"auth:pwd_changed:{user_id}"


def _set_mem_password_changed(user_id: str, changed_at: float, ttl_seconds: int) -> None:
    _password_changed_mem[user_id] = (changed_at, time.monotonic() + max(1, ttl_seconds))


def _get_mem_password_changed(user_id: str) -> float | None:
    entry = _password_changed_mem.get(user_id)
    if not entry:
        return None
    changed_at, expires_at = entry
    if time.monotonic() >= expires_at:
        _password_changed_mem.pop(user_id, None)
        return None
    return changed_at


async def set_password_changed_at(
    user_id: str,
    changed_at: float | None = None,
    ttl_seconds: int | None = None,
) -> float:
    """Record when a user's password was last reset, with in-memory fallback."""
    global _redis_down_until
    ts = time.time() if changed_at is None else float(changed_at)
    ttl = max(
        1,
        ttl_seconds if ttl_seconds is not None else settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )
    if time.monotonic() < _redis_down_until or not hasattr(_redis, "set"):
        _set_mem_password_changed(user_id, ts, ttl)
        return ts
    try:
        await _redis.set(_pwd_changed_key(user_id), str(ts), ex=ttl)
    except RedisError:
        _mark_redis_down("Password-change timestamp Redis unavailable")
        _set_mem_password_changed(user_id, ts, ttl)
    return ts


async def get_password_changed_at(user_id: str, fail_closed: bool = False) -> float | None:
    """Return the Unix timestamp of the user's last password reset, or None."""
    if not hasattr(_redis, "get"):
        return _get_mem_password_changed(user_id)
    if time.monotonic() < _redis_down_until:
        if fail_closed:
            raise SessionStoreUnavailableError("Password-change check unavailable")
        return _get_mem_password_changed(user_id)
    try:
        raw = await _redis.get(_pwd_changed_key(user_id))
    except RedisError as exc:
        _mark_redis_down("Password-change timestamp check Redis unavailable")
        if fail_closed:
            raise SessionStoreUnavailableError("Password-change check unavailable") from exc
        return _get_mem_password_changed(user_id)
    if raw is None:
        return _get_mem_password_changed(user_id)
    try:
        return float(raw)
    except (TypeError, ValueError):
        return None
