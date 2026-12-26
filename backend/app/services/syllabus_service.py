"""Per-school syllabus helper merging base CBSE taxonomy with HOD-framed entries."""

import logging
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.syllabus import SchoolSyllabusEntry

log = logging.getLogger(__name__)


async def list_school_syllabus_entries(db: AsyncSession | None, school_id: UUID) -> list[SchoolSyllabusEntry]:
    if db is None or not hasattr(db, "execute"):
        return []
    try:
        res = await db.execute(
            select(SchoolSyllabusEntry)
            .where(SchoolSyllabusEntry.school_id == school_id)
            .order_by(
                SchoolSyllabusEntry.class_level.asc(),
                SchoolSyllabusEntry.subject.asc(),
                SchoolSyllabusEntry.chapter.asc(),
                SchoolSyllabusEntry.topic.asc(),
            )
        )
        return list(res.scalars().all())
    except SQLAlchemyError:
        log.warning("school_syllabus_entries unavailable; falling back to base CBSE syllabus")
        try:
            await db.rollback()
        except Exception:
            pass
        return []


async def get_school_syllabus(db: AsyncSession, school_id: UUID):
    from ai_engine.classification.syllabus import load_syllabus

    base = load_syllabus()
    rows = await list_school_syllabus_entries(db, school_id)
    if not rows:
        return base
    return base.merge_custom_entries(
        [
            {
                "board": r.board,
                "class_level": r.class_level,
                "subject": r.subject,
                "chapter": r.chapter,
                "topic": r.topic,
                "description": r.description,
                "keywords": list(r.keywords or []),
            }
            for r in rows
        ]
    )
