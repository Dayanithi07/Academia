"""Background sweep: finalise attempts past their deadline and tell teachers the scripts are ready."""

import asyncio
import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import text

from app.core import cache_policy
from app.core.metrics import record_failure
from app.db.database import AsyncSessionLocal
from app.repositories.exam_repo import ExamRepository
from app.repositories.notification_repo import NotificationRepository
from app.services.exam_service import ExamService
from app.services.exam_timer import _redis

log = logging.getLogger("academia.exam_sweeper")
INTERVAL_SECONDS = 30


async def sweep_once() -> None:
    async with AsyncSessionLocal() as db:
        bind = getattr(db, "bind", None)
        if bind is not None and bind.dialect.name == "postgresql":
            await db.execute(text("SELECT set_config('app.rls_bypass', 'on', true)"))
        closed = await ExamService(db).close_expired_attempts()
        now = datetime.now(timezone.utc)
        for exam in await ExamRepository(db).list_closing_exams(now, now - timedelta(hours=2)):
            # NX key: only one worker announces each exam, and only once.
            if not await _redis.set(f"exam:closed_notified:{exam.id}", "1", nx=True, ex=86400):
                continue
            await NotificationRepository(db).emit(
                school_id=exam.school_id,
                target_role="Teacher",
                title="Scripts ready",
                detail=f"{exam.title} has closed. Scripts are ready to evaluate.",
                path="/teacher/scripts",
            )
            await cache_policy.exams_changed(exam.school_id)
        if closed:
            log.info("exam_sweeper closed %s expired attempts", closed)


async def run_forever() -> None:
    while True:
        try:
            await sweep_once()
        except asyncio.CancelledError:
            raise
        except Exception as exc:  # never let a transient DB/Valkey error kill the loop
            record_failure("sweeper_error", detail=str(exc))
            log.exception("exam sweep failed")
        await asyncio.sleep(INTERVAL_SECONDS)
