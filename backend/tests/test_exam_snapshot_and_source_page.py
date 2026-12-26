"""Unit tests for P1-7 (Question.source_page) and P1-8 (Exam.question_snapshots)."""

import asyncio
import sys
from datetime import datetime, timedelta, timezone
from pathlib import Path
from types import SimpleNamespace
from uuid import uuid4

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

import pytest

from app.models.exam import Exam
from app.models.question_bank import Question
from app.schemas.exam import ExamCreate
from app.schemas.paper import QuestionCreate, QuestionOut
from app.services import exam_service as svc
from app.services.paper_service import PaperService

SCHOOL_ID = uuid4()
PAPER_ID = uuid4()
STUDENT_ID = uuid4()


def run(coro):
    return asyncio.run(coro)


class _FakeExamRepo:
    def __init__(self) -> None:
        self.db = None
        self.exams: dict = {}
        self.attempts: list = []

    async def create_exam(self, exam: Exam) -> Exam:
        if not exam.id:
            exam.id = uuid4()
        self.exams[exam.id] = exam
        return exam

    async def get_exam(self, exam_id, school_id=None):
        return self.exams.get(exam_id)

    async def list_student_attempts(self, student_id, school_id=None):
        return [a for a in self.attempts if a.student_id == student_id]

    async def create_attempt(self, attempt):
        attempt.id = uuid4()
        attempt.violation_count = 0
        self.attempts.append(attempt)
        return attempt


class _FakePaperRepo:
    def __init__(self, questions: list[Question]) -> None:
        self.questions = questions
        self.paper = SimpleNamespace(
            id=PAPER_ID,
            school_id=SCHOOL_ID,
            title="Physics Sample",
            board="CBSE",
            class_level=12,
            subject="Physics",
        )

    async def list_approved_questions(self, *, class_level: int, subject: str, school_id):
        return [
            q
            for q in self.questions
            if q.class_level == class_level
            and q.subject == subject
            and q.school_id == school_id
            and q.status == "Approved"
        ]

    async def get_paper(self, paper_id, school_id=None):
        return self.paper if paper_id == PAPER_ID else None

    async def create_question(self, question: Question) -> Question:
        if not question.id:
            question.id = uuid4()
        self.questions.append(question)
        return question


def _make_question(*, stem: str = "State Ohm's law.", marks: int = 2, source_page: int | None = None) -> Question:
    return Question(
        id=uuid4(),
        paper_id=PAPER_ID,
        school_id=SCHOOL_ID,
        stem=stem,
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Current Electricity",
        topic="Ohm's Law",
        marks=marks,
        difficulty="Easy",
        confidence=0.95,
        status="Approved",
        options=["V = IR", "V = I/R", "V = R/I", "None"],
        correct_option=0,
        source_page=source_page,
    )


def test_exam_snapshot_freezes_questions_against_later_bank_edits(monkeypatch):
    async def noop(*args, **kwargs):
        return None

    monkeypatch.setattr(svc, "set_exam_deadline", noop)
    monkeypatch.setattr(svc, "get_exam_deadline", noop)
    monkeypatch.setattr(svc, "get_autosave_state", noop)

    q1 = _make_question(stem="Original stem Q1", marks=6)
    q2 = _make_question(stem="Original stem Q2", marks=4)

    service = svc.ExamService.__new__(svc.ExamService)
    service.exams = _FakeExamRepo()
    service.papers = _FakePaperRepo([q1, q2])

    async def _no_notify(*args, **kwargs):
        return None

    monkeypatch.setattr(service, "_notify_published", _no_notify)

    now = datetime.now(timezone.utc)
    body = ExamCreate(
        title="Unit Test 1",
        class_level=12,
        subject="Physics",
        duration_minutes=60,
        total_marks=10,
        question_ids=[q1.id, q2.id],
        publish=True,
        opens_at=now - timedelta(minutes=5),
        closes_at=now + timedelta(hours=2),
    )
    exam = run(service.create_exam(SCHOOL_ID, body))

    assert exam.question_snapshots is not None
    assert len(exam.question_snapshots) == 2
    assert exam.question_snapshots[0]["stem"] == "Original stem Q1"
    assert exam.question_snapshots[0]["marks"] == 6
    assert set(exam.question_snapshots[0].keys()) == {
        "id",
        "stem",
        "options",
        "correct_option",
        "marks",
        "chapter",
        "topic",
        "difficulty",
    }

    # Mutate the bank questions after the exam is live.
    q1.stem = "Edited stem in bank"
    q1.marks = 12
    q2.stem = "Edited Q2"

    served = run(service.questions_for(exam))
    assert [q.stem for q in served] == ["Original stem Q1", "Original stem Q2"]
    assert [q.marks for q in served] == [6, 4]

    started = run(service.start_exam(exam.id, STUDENT_ID, "Asha", SCHOOL_ID))
    assert [q.stem for q in started.questions] == ["Original stem Q1", "Original stem Q2"]
    assert [q.marks for q in started.questions] == [6, 4]


def test_legacy_exam_without_snapshot_falls_back_to_bank():
    q1 = _make_question(stem="Live bank question", marks=4)
    service = svc.ExamService.__new__(svc.ExamService)
    service.exams = _FakeExamRepo()
    service.papers = _FakePaperRepo([q1])

    legacy_exam = Exam(
        id=uuid4(),
        title="Legacy Exam",
        school_id=SCHOOL_ID,
        class_level=12,
        subject="Physics",
        duration_minutes=60,
        total_marks=4,
        question_ids=[str(q1.id)],
        question_snapshots=None,
        status="Live",
    )

    served = run(service.questions_for(legacy_exam))
    assert len(served) == 1
    assert served[0].stem == "Live bank question"
    assert served[0].marks == 4


def test_source_page_persisted_and_returned_on_question_out():
    repo = _FakePaperRepo([])
    paper_svc = PaperService.__new__(PaperService)
    paper_svc.repo = repo

    created = run(
        paper_svc.add_question(
            PAPER_ID,
            SCHOOL_ID,
            QuestionCreate(
                stem="Define electric flux and write its SI unit.",
                board="CBSE",
                class_level=12,
                subject="Physics",
                chapter="Electrostatics",
                topic="Electric Flux",
                marks=2,
                difficulty="Easy",
                source_page=3,
            ),
        )
    )
    assert created.source_page == 3

    out = QuestionOut.model_validate(created)
    assert out.source_page == 3

    without_page = _make_question(source_page=None)
    assert QuestionOut.model_validate(without_page).source_page is None
