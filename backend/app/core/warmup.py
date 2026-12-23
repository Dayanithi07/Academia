"""Open the first database and Valkey connections at startup.

Each new TLS connection to a hosted database or cache takes 1-2 s, which the first
person to sign in would otherwise wait for.
"""

import asyncio
import logging

from sqlalchemy import text

from app.db.database import AsyncSessionLocal
from app.services import session_store

log = logging.getLogger(__name__)


async def _warm_database() -> None:
    async with AsyncSessionLocal() as session:
        await session.execute(text("SELECT 1"))


async def warm_up(timeout_seconds: float = 8.0) -> None:
    """Best effort: never delays startup beyond the timeout or stops it on an error."""
    tasks = (_warm_database(), _warm_database(), session_store._redis.ping())
    try:
        results = await asyncio.wait_for(
            asyncio.gather(*tasks, return_exceptions=True), timeout=timeout_seconds
        )
    except asyncio.TimeoutError:
        log.warning("Connection warm-up timed out")
        return
    for result in results:
        if isinstance(result, Exception):
            log.warning("Connection warm-up failed: %s", type(result).__name__)
