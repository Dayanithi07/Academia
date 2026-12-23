"""Clear the API response cache after the worker writes papers or questions directly.

Uses the key format of app.core.cache (imported, so it cannot drift). Never raises: if Valkey is
unreachable the entries simply expire on their TTL.
"""

import logging

import redis

from app.core import cache, cache_policy as cp
from app.core.config import settings

log = logging.getLogger(__name__)



def bust_school_cache(school_id: str) -> None:
    """Same tags as cache_policy.papers_changed."""
    pairs = [(school_id, r) for r in (cp.PAPERS, cp.BANK, cp.DUPLICATES)] + [(cp.ADMIN, cp.CONTENT)]
    try:
        client = redis.Redis.from_url(settings.REDIS_URL, socket_connect_timeout=2, socket_timeout=2)
        try:
            tags = [cache.tag_key(*p) for p in pairs]
            keys = set().union(*(client.smembers(t) for t in tags))
            with client.pipeline(transaction=False) as pipe:
                pipe.delete(*keys, *tags)
                for p in pairs:
                    vkey = cache.version_key(*p)
                    pipe.incr(vkey)
                    pipe.expire(vkey, cache.VERSION_TTL_SECONDS)
                pipe.execute()
        finally:
            client.close()
    except Exception:  # noqa: BLE001 - cache busting is best effort
        log.warning("Could not clear the API cache for school %s", school_id, exc_info=True)
