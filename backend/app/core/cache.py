"""Response cache on Valkey: shared by every worker, fails open, invalidated by tag.

Keys look like ``v1:{scope}:{resource}[:{params-hash}]``. The scope is a school id, a user id
(``u-<id>``), ``admin`` or ``public``, so one tenant can never be served another's entry.
Every entry is also added to a tag set per (scope, resource); a write deletes the whole tag.

If Valkey is slow or down the cache steps aside for 30 s: reads fall back to a very short
in-process copy (10 s at most) and the database stays the source of truth.
"""

import asyncio
import hashlib
import json
import logging
import time
from functools import lru_cache
from typing import Any, Awaitable, Callable, Iterable

import redis.asyncio as aioredis
from fastapi import Request, Response
from fastapi.encoders import jsonable_encoder
from pydantic import TypeAdapter
from redis.exceptions import RedisError

from app.core.config import settings
from app.core.metrics import record_failure, set_degraded

log = logging.getLogger(__name__)

CACHE_VERSION = "v1"  # bump to drop every cached entry at once
MAX_ENTRY_BYTES = 2 * 1024 * 1024
TAG_TTL_SECONDS = 2 * 60 * 60  # longer than any entry TTL, so a tag never expires first
VERSION_TTL_SECONDS = 7 * 24 * 60 * 60  # change counters behind GET /sync
LOCAL_FALLBACK_MAX_TTL = 10.0
_COOLDOWN_SECONDS = 30.0

Tag = tuple[str, str]  # (scope, resource)

# The cache must never make a request slower than the database would: fail fast.
_client = aioredis.from_url(
    settings.REDIS_URL,
    decode_responses=True,
    socket_connect_timeout=1.5,
    socket_timeout=1.0,
    health_check_interval=30,
)
_down_until = 0.0
_local: dict[str, tuple[str, float]] = {}
_local_tags: dict[str, set[str]] = {}
_inflight: dict[str, "asyncio.Future[str]"] = {}
stats = {"hit": 0, "miss": 0, "bypass": 0, "error": 0}


def enabled() -> bool:
    return bool(settings.CACHE_ENABLED)


def make_key(scope: str, resource: str, params: dict[str, Any] | None = None) -> str:
    key = f"{CACHE_VERSION}:{scope}:{resource}"
    clean = {k: v for k, v in (params or {}).items() if v is not None}
    if clean:
        digest = hashlib.sha1(json.dumps(clean, sort_keys=True, default=str).encode()).hexdigest()[:16]
        key += f":{digest}"
    return key


def tag_key(scope: str, resource: str) -> str:
    return f"{CACHE_VERSION}:tag:{scope}:{resource}"


def version_key(scope: str, resource: str) -> str:
    """Counter bumped by every invalidation of (scope, resource); read by GET /sync.
    The worker (worker/tasks/cache_bust.py) mirrors this format; a test fails if they drift."""
    return f"{CACHE_VERSION}:ver:{scope}:{resource}"


def _redis_ready() -> bool:
    return time.monotonic() >= _down_until


def _mark_down(action: str) -> None:
    global _down_until
    _down_until = time.monotonic() + _COOLDOWN_SECONDS
    stats["error"] += 1
    record_failure("cache_degraded", detail=f"cache {action} unavailable")
    set_degraded("valkey", True)
    log.warning("Cache %s unavailable; serving from the database for %ss", action, _COOLDOWN_SECONDS, exc_info=True)


def _local_get(key: str) -> str | None:
    entry = _local.get(key)
    if entry and entry[1] > time.monotonic():
        return entry[0]
    _local.pop(key, None)
    return None


def _local_put(key: str, value: str, ttl: float, tags: Iterable[str]) -> None:
    _local[key] = (value, time.monotonic() + min(ttl, LOCAL_FALLBACK_MAX_TTL))
    for tag in tags:
        _local_tags.setdefault(tag, set()).add(key)
    if len(_local) > 500:  # outage safety valve
        _local.clear()
        _local_tags.clear()


def _local_drop(tags: Iterable[str]) -> None:
    for tag in tags:
        for key in _local_tags.pop(tag, ()):
            _local.pop(key, None)


async def get(key: str) -> str | None:
    if not enabled():
        return None
    if not _redis_ready():
        return _local_get(key)
    try:
        return await _client.get(key)
    except RedisError:
        _mark_down("read")
        return _local_get(key)


async def get_many(keys: list[str]) -> list[str | None]:
    """Several reads in one Valkey round trip."""
    if not enabled():
        return [None] * len(keys)
    if not _redis_ready():
        return [_local_get(k) for k in keys]
    try:
        return list(await _client.mget(keys))
    except RedisError:
        _mark_down("read")
        return [_local_get(k) for k in keys]


async def versions(tags: list[Tag]) -> list[int] | None:
    """Change counters for the given (scope, resource) pairs, or None if the cache is unavailable."""
    if not enabled() or not _redis_ready():
        return None
    try:
        raw = await _client.mget([version_key(*t) for t in tags])
    except RedisError:
        _mark_down("read")
        return None
    return [int(v) if v else 0 for v in raw]


async def put(key: str, value: str, ttl: int, tags: Iterable[Tag]) -> None:
    if not enabled() or len(value) > MAX_ENTRY_BYTES:
        return
    tag_names = [tag_key(*t) for t in tags]
    if not _redis_ready():
        _local_put(key, value, ttl, tag_names)
        return
    try:
        async with _client.pipeline(transaction=False) as pipe:
            pipe.set(key, value, ex=ttl)
            for name in tag_names:
                pipe.sadd(name, key)
                pipe.expire(name, TAG_TTL_SECONDS)
            await pipe.execute()
    except RedisError:
        _mark_down("write")
        _local_put(key, value, ttl, tag_names)


async def invalidate(scope: str, *resources: str) -> None:
    """Delete every cached entry of the given resources for one scope. Never raises."""
    if not resources:
        return
    tag_names = [tag_key(scope, r) for r in resources]
    _local_drop(tag_names)
    if not enabled() or not _redis_ready():
        return
    try:
        async with _client.pipeline(transaction=False) as pipe:
            for name in tag_names:
                pipe.smembers(name)
            for r in resources:  # bump even if nothing was cached: other users' /sync must see it
                vkey = version_key(scope, r)
                pipe.incr(vkey)
                pipe.expire(vkey, VERSION_TTL_SECONDS)
            members = (await pipe.execute())[: len(tag_names)]
        keys = {k for m in members for k in m}
        await _client.delete(*keys, *tag_names)
    except RedisError:
        _mark_down("invalidation")


async def invalidate_many(tags: Iterable[Tag]) -> None:
    grouped: dict[str, list[str]] = {}
    for scope, resource in tags:
        grouped.setdefault(scope, []).append(resource)
    await asyncio.gather(*(invalidate(scope, *res) for scope, res in grouped.items()))


@lru_cache(maxsize=64)
def _adapter(response_type: Any) -> TypeAdapter:
    return TypeAdapter(response_type)


def serialize(data: Any, response_type: Any = None) -> str:
    """Same JSON FastAPI would send for this value, as a string ready to store."""
    if response_type is not None:
        adapter = _adapter(response_type)
        return adapter.dump_json(adapter.validate_python(data, from_attributes=True), by_alias=True).decode()
    return json.dumps(jsonable_encoder(data), separators=(",", ":"))


async def fetch(
    key: str,
    ttl: int,
    tags: Iterable[Tag],
    load: Callable[[], Awaitable[Any]],
    response_type: Any = None,
) -> tuple[str, str]:
    """Return (json, "HIT" | "MISS" | "BYPASS"). Concurrent misses in a worker share one load."""
    if not enabled():
        stats["bypass"] += 1
        return serialize(await load(), response_type), "BYPASS"

    cached = await get(key)
    if cached is not None:
        stats["hit"] += 1
        return cached, "HIT"

    stats["miss"] += 1
    leader = _inflight.get(key)
    if leader is not None:
        try:
            return await leader, "MISS"
        except Exception:  # the leader failed or was cancelled: load it ourselves
            pass

    future: asyncio.Future[str] = asyncio.get_running_loop().create_future()
    _inflight[key] = future
    try:
        body = serialize(await load(), response_type)
        await put(key, body, ttl, list(tags))
        future.set_result(body)
        return body, "MISS"
    except BaseException as exc:
        future.set_exception(exc if isinstance(exc, Exception) else RuntimeError("cache load cancelled"))
        future.exception()  # mark retrieved so asyncio does not warn when nobody waits
        raise
    finally:
        if _inflight.get(key) is future:
            del _inflight[key]


def respond(request: Request, body: str, status: str, browser_max_age: int = 0) -> Response:
    """JSON response with an ETag. The browser always revalidates (a 304 carries no body) unless
    ``browser_max_age`` is set, which is only for data that is identical for everyone."""
    etag = 'W/"' + hashlib.sha1(body.encode()).hexdigest()[:20] + '"'
    headers = {
        "ETag": etag,
        "X-Cache": status,
        "Vary": "Authorization",
        "Cache-Control": f"private, max-age={browser_max_age}" if browser_max_age else "private, no-cache",
    }
    if etag in request.headers.get("if-none-match", ""):
        return Response(status_code=304, headers=headers)
    return Response(content=body, media_type="application/json", headers=headers)


async def cached_json(
    request: Request,
    *,
    scope: str,
    resource: str,
    ttl: int,
    load: Callable[[], Awaitable[Any]],
    params: dict[str, Any] | None = None,
    tags: Iterable[Tag] | None = None,
    response_type: Any = None,
    browser_max_age: int = 0,
) -> Response:
    key = make_key(scope, resource, params)
    body, status = await fetch(key, ttl, list(tags) if tags is not None else [(scope, resource)], load, response_type)
    return respond(request, body, status, browser_max_age)
