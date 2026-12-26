"""Tests for HOD Syllabus Framing: merged syllabus outline + keyword classification."""

import asyncio
import sys
import uuid
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from ai_engine.classification.classifier import SyllabusClassifier
from ai_engine.classification.syllabus import load_syllabus
from app.db.database import Base
from app.models.school import School
from app.models.syllabus import SchoolSyllabusEntry
from app.services.syllabus_service import get_school_syllabus


def test_merge_custom_entries_and_keyword_classification():
    base = load_syllabus()
    merged = base.merge_custom_entries(
        [
            {
                "board": "CBSE",
                "class_level": 12,
                "subject": "Physics",
                "chapter": "Quantum Computing Basics",
                "topic": "Qubit Superposition",
                "description": "Custom school module on quantum states",
                "keywords": ["qubit", "bloch sphere", "hadamard gate"],
            }
        ]
    )
    assert merged.has("CBSE", 12, "Physics", "Quantum Computing Basics", "Qubit Superposition")
    assert not base.has("CBSE", 12, "Physics", "Quantum Computing Basics", "Qubit Superposition")

    clf = SyllabusClassifier(syllabus=base)
    res = clf.classify(
        "Explain the action of a Hadamard gate on a qubit on the Bloch sphere.",
        board_hint="CBSE",
        subject_hint="Physics",
        class_hint=12,
        syllabus=merged,
    )
    assert res.chapter == "Quantum Computing Basics"
    assert res.topic == "Qubit Superposition"
    assert res.method == "keyword"
    assert res.needs_review is True


def test_get_school_syllabus_from_db():
    async def _run():
        engine = create_async_engine("sqlite+aiosqlite:///:memory:")
        async with engine.begin() as conn:
            await conn.run_sync(lambda sc: SchoolSyllabusEntry.__table__.create(sc))
        Session = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
        school_id = uuid.uuid4()
        try:
            async with Session() as db:
                db.add(
                    SchoolSyllabusEntry(
                        school_id=school_id,
                        board="CBSE",
                        class_level=10,
                        subject="Mathematics",
                        chapter="Vedic Mathematics",
                        topic="Nikhilam Multiplication",
                        description="School enrichment topic",
                        keywords=["nikhilam", "vedic multiplication"],
                    )
                )
                await db.commit()
                merged = await get_school_syllabus(db, school_id)
                assert merged.has("CBSE", 10, "Mathematics", "Vedic Mathematics", "Nikhilam Multiplication")
        finally:
            await engine.dispose()

    asyncio.run(_run())
