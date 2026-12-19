import json
from datetime import datetime, timedelta, timezone
import redis.asyncio as aioredis

from app.core.config import settings

_redis = aioredis.from_url(settings.REDIS_URL, decode_responses=True)


async def set_exam_deadline(attempt_id: str, duration_minutes: int) -> datetime:
    """Store server-enforced deadline in Redis for an exam attempt."""
    deadline = datetime.now(timezone.utc) + timedelta(minutes=duration_minutes)
    await _redis.set(
        f"exam:deadline:{attempt_id}",
        deadline.isoformat(),
        ex=duration_minutes * 60 + 3600,
    )
    return deadline


async def get_exam_deadline(attempt_id: str) -> datetime | None:
    raw = await _redis.get(f"exam:deadline:{attempt_id}")
    return datetime.fromisoformat(raw) if raw else None


async def save_autosave_state(
    attempt_id: str, answers: dict[str, str], marked_ids: list[str]
) -> None:
    """Persist student autosave progress in Redis."""
    payload = json.dumps({"answers": answers, "marked_ids": marked_ids})
    await _redis.set(f"exam:autosave:{attempt_id}", payload, ex=86400)


async def get_autosave_state(attempt_id: str) -> dict | None:
    raw = await _redis.get(f"exam:autosave:{attempt_id}")
    return json.loads(raw) if raw else None


async def delete_autosave_state(attempt_id: str) -> None:
    """Clear persisted autosave state after final submission."""
    await _redis.delete(f"exam:autosave:{attempt_id}")


async def acquire_submit_lock(idempotency_key: str) -> bool:
    """Prevent duplicate simultaneous submissions using a Redis NX lock."""
    return bool(
        await _redis.set(f"exam:submit_lock:{idempotency_key}", "1", nx=True, ex=300)
    )
