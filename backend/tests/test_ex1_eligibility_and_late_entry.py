"""Tests for EX-1 items 1 & 2: student eligibility and late-entry cutoff."""

import asyncio
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app.models.exam import Exam
from app.models.user import User
from app.schemas.exam import ExamCreate, ExamOut
from app.services.exam_service import ExamService


class _FakeRepo:
    def __init__(self, exam: Exam):
        self.exam = exam
        self.attempts = []
        self.db = None

    async def get_exam(self, exam_id, school_id=None):
        if exam_id == self.exam.id:
            return self.exam
        return None

    async def list_student_attempts(self, student_id, school_id=None):
        return [a for a in self.attempts if a.student_id == student_id]

    async def create_attempt(self, attempt):
        attempt.id = attempt.id or uuid.uuid4()
        self.attempts.append(attempt)
        return attempt

    async def save_exam(self, exam):
        return exam


def _make_exam(section: str = "A", late_entry_minutes: int = 10, opens_offset_mins: int = -2) -> Exam:
    now = datetime.now(timezone.utc)
    qid = str(uuid.uuid4())
    return Exam(
        id=uuid.uuid4(),
        title="Class 12 Section A Physics",
        school_id=uuid.uuid4(),
        class_level=12,
        section=section,
        subject="Physics",
        duration_minutes=30,
        late_entry_minutes=late_entry_minutes,
        total_marks=10,
        question_ids=[qid],
        question_snapshots=[
            {
                "id": qid,
                "stem": "What is the SI unit of electric flux?",
                "marks": 1,
                "options": ["N m^2 / C", "V / m", "C / m", "J / C"],
                "answer_key": "N m^2 / C",
                "chapter": "Electrostatics",
                "topic": "Gauss Law",
                "difficulty": "Easy",
            }
        ],
        status="Live",
        opens_at=now + timedelta(minutes=opens_offset_mins),
        closes_at=now + timedelta(minutes=60),
        violation_policy="warn",
        max_violations=3,
        active_takers=0,
    )


def test_exam_schema_defaults_section_and_late_entry():
    payload = ExamCreate(
        title="Physics Unit Test",
        class_level=12,
        subject="Physics",
        duration_minutes=30,
        total_marks=20,
    )
    assert payload.section == "All"
    assert payload.late_entry_minutes == 10

    exam = _make_exam(section="B", late_entry_minutes=15)
    out = ExamOut.model_validate(exam)
    assert out.section == "B"
    assert out.late_entry_minutes == 15


def test_eligibility_class_and_section_rules():
    async def _run():
        exam = _make_exam(section="A", late_entry_minutes=15, opens_offset_mins=-2)
        svc = ExamService(db=None)  # type: ignore[arg-type]
        svc.exams = _FakeRepo(exam)  # type: ignore[assignment]

        wrong_class = User(
            id=uuid.uuid4(),
            name="Class 10 Student",
            email="c10@test.edu",
            school_id=exam.school_id,
            role="Student",
            class_level=10,
            section="A",
        )
        with pytest.raises(HTTPException) as exc:
            await svc.start_exam(exam.id, wrong_class.id, wrong_class.name, exam.school_id, student=wrong_class)
        assert exc.value.status_code == 403

        wrong_sec = User(
            id=uuid.uuid4(),
            name="Section B Student",
            email="sb@test.edu",
            school_id=exam.school_id,
            role="Student",
            class_level=12,
            section="B",
        )
        with pytest.raises(HTTPException) as exc:
            await svc.start_exam(exam.id, wrong_sec.id, wrong_sec.name, exam.school_id, student=wrong_sec)
        assert exc.value.status_code == 403

        eligible = User(
            id=uuid.uuid4(),
            name="Section A Student",
            email="sa@test.edu",
            school_id=exam.school_id,
            role="Student",
            class_level=12,
            section="a",
        )
        res = await svc.start_exam(exam.id, eligible.id, eligible.name, exam.school_id, student=eligible)
        assert res.exam_id == exam.id

        legacy = User(
            id=uuid.uuid4(),
            name="Legacy Demo Student",
            email="legacy@test.edu",
            school_id=exam.school_id,
            role="Student",
            class_level=None,
            section=None,
        )
        res_legacy = await svc.start_exam(exam.id, legacy.id, legacy.name, exam.school_id, student=legacy)
        assert res_legacy.exam_id == exam.id

    asyncio.run(_run())


def test_late_entry_cutoff_blocks_late_new_entry():
    async def _run():
        exam = _make_exam(section="All", late_entry_minutes=5, opens_offset_mins=-10)
        svc = ExamService(db=None)  # type: ignore[arg-type]
        svc.exams = _FakeRepo(exam)  # type: ignore[assignment]

        late_student = User(
            id=uuid.uuid4(),
            name="Late Student",
            email="late@test.edu",
            school_id=exam.school_id,
            role="Student",
            class_level=12,
            section="A",
        )
        with pytest.raises(HTTPException) as exc:
            await svc.start_exam(exam.id, late_student.id, late_student.name, exam.school_id, student=late_student)
        assert exc.value.status_code == 403
        assert "Late entry window" in exc.value.detail

    asyncio.run(_run())
