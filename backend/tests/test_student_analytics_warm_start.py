"""Tests for F-9 / L2: warm-start recommendations, practice MCQ check, and enriched performance."""

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pytest

from test_tenant_isolation import tenant_env  # noqa: F401  (first: puts repo root on sys.path via app.main)

from app.core import cache_policy as cp
from app.models.exam import Exam, ExamAttempt
from app.models.question_bank import Question
from app.repositories.exam_repo import ExamRepository
from app.repositories.paper_repo import PaperRepository
from app.services import student_analytics as sa_mod
from app.services.student_analytics import StudentAnalyticsService


@pytest.fixture
def env(tenant_env, monkeypatch):  # noqa: F811
    e = tenant_env
    e.db.attempts.clear()
    sa_mod._practice_mem.clear()
    monkeypatch.setattr(sa_mod, "_redis_down_until", float("inf"))

    now = datetime.now(timezone.utc)
    approved_paper_id = next(p.id for p in e.db.papers if p.school_id == e.dpa_school_id and p.status == "Approved")
    q_optics = Question(
        id=uuid4(),
        paper_id=approved_paper_id,
        school_id=e.dpa_school_id,
        stem="What is Snell's law?",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Optics",
        topic="Refraction",
        marks=1,
        difficulty="Easy",
        confidence=0.95,
        status="Approved",
        options=["n1 sin i = n2 sin r", "V = IR", "F = ma", "E = mc^2"],
        correct_option=0,
        ai_explanation="Snell's law relates angles of incidence and refraction.",
        created_at=now,
        updated_at=now,
    )
    q_optics_hard = Question(
        id=uuid4(),
        paper_id=approved_paper_id,
        school_id=e.dpa_school_id,
        stem="Derive lens maker's formula.",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Optics",
        topic="Refraction",
        marks=3,
        difficulty="Hard",
        confidence=0.9,
        status="Approved",
        options=None,
        correct_option=None,
        created_at=now,
        updated_at=now,
    )
    q_electro_mcq = Question(
        id=uuid4(),
        paper_id=approved_paper_id,
        school_id=e.dpa_school_id,
        stem="SI unit of electric flux?",
        board="CBSE",
        class_level=12,
        subject="Physics",
        chapter="Electrostatics",
        topic="Gauss Law",
        marks=1,
        difficulty="Easy",
        confidence=0.95,
        status="Approved",
        options=["N m^2 / C", "J / C", "V / m", "C / m^2"],
        correct_option=0,
        ai_explanation="Electric flux is E * A, so N m^2 / C.",
        created_at=now,
        updated_at=now,
    )
    e.db.questions.extend([q_optics, q_optics_hard, q_electro_mcq])
    e.q_optics = q_optics
    e.q_optics_hard = q_optics_hard
    e.q_electro_mcq = q_electro_mcq

    async def list_approved(self, *, board=None, class_level=None, subject=None, chapter=None,
                            difficulty=None, school_id=None, school_ids=None):
        rows = [q for q in e.db.questions if q.status == "Approved"]
        if school_id:
            rows = [q for q in rows if q.school_id == school_id]
        if subject:
            rows = [q for q in rows if q.subject == subject]
        return rows

    async def get_question(self, question_id, school_id=None):
        for q in e.db.questions:
            if q.id == question_id and (school_id is None or q.school_id == school_id):
                return q
        return None

    async def get_questions(self, question_ids, school_id=None):
        wanted = set(question_ids)
        return {
            q.id: q
            for q in e.db.questions
            if q.id in wanted and (school_id is None or q.school_id == school_id)
        }

    async def list_student_attempts(self, student_id, school_id=None):
        return [
            a
            for a in e.db.attempts
            if a.student_id == student_id and (school_id is None or a.school_id == school_id)
        ]

    async def list_exams(self, school_id=None):
        return [ex for ex in e.db.exams if school_id is None or ex.school_id == school_id]

    monkeypatch.setattr(PaperRepository, "list_approved_questions", list_approved)
    monkeypatch.setattr(PaperRepository, "get_question", get_question)
    monkeypatch.setattr(PaperRepository, "get_questions", get_questions)
    monkeypatch.setattr(ExamRepository, "list_student_attempts", list_student_attempts)
    monkeypatch.setattr(ExamRepository, "list_exams", list_exams)
    return e


def test_interaction_data_extracts_real_attempt_answers_and_scores():
    now = datetime.now(timezone.utc)
    q1, q2, q3 = str(uuid4()), str(uuid4()), str(uuid4())
    questions_by_id = {
        q1: SimpleNamespace(marks=1, correct_option=2),
        q2: SimpleNamespace(marks=4, correct_option=None),
        q3: SimpleNamespace(marks=1, correct_option=1),
    }
    attempts = [
        SimpleNamespace(
            status="In Progress",
            answers={q1: "2"},
            question_scores=None,
            started_at=now - timedelta(minutes=5),
            submitted_at=None,
            score=None,
            max_score=6,
        ),
        SimpleNamespace(
            status="Evaluated",
            answers={q1: "2", q2: "Derivation text"},
            question_scores={"marks": {q1: 1.0, q2: 1.0}, "remarks": {q2: "Incomplete"}},
            started_at=now - timedelta(seconds=120),
            submitted_at=now,
            score=2.0,
            max_score=5.0,
        ),
        SimpleNamespace(
            status="Submitted",
            answers={q3: "B"},
            question_scores=None,
            started_at=now - timedelta(seconds=30),
            submitted_at=now,
            score=None,
            max_score=1.0,
        ),
    ]

    data = StudentAnalyticsService._interaction_data(attempts, questions_by_id=questions_by_id)
    assert data[q1] == {"attempts": 1, "correct": 1, "time_sec": 60.0}
    assert data[q2] == {"attempts": 1, "correct": 0, "time_sec": 60.0}
    assert data[q3] == {"attempts": 1, "correct": 1, "time_sec": 30.0}


def test_warm_start_recommendations_boost_weak_chapter_from_exam_attempts(env):
    now = datetime.now(timezone.utc)
    exam = Exam(
        id=uuid4(),
        title="Physics Unit Test",
        school_id=env.dpa_school_id,
        class_level=12,
        subject="Physics",
        duration_minutes=60,
        total_marks=4,
        question_ids=[str(env.q_optics.id), str(env.q_electro_mcq.id)],
        status="Completed",
        created_at=now,
        updated_at=now,
    )
    env.db.exams.append(exam)
    # Student got Optics wrong (0/1) and Electrostatics right (1/1)
    env.db.attempts.append(
        ExamAttempt(
            id=uuid4(),
            exam_id=exam.id,
            student_id=env.dpa_student.id,
            student_name=env.dpa_student.name,
            started_at=now - timedelta(minutes=10),
            submitted_at=now,
            score=1.0,
            max_score=2.0,
            status="Evaluated",
            idempotency_key="k1",
            school_id=env.dpa_school_id,
            answers={str(env.q_optics.id): "1", str(env.q_electro_mcq.id): "0"},
            question_scores={"marks": {str(env.q_optics.id): 0.0, str(env.q_electro_mcq.id): 1.0}, "remarks": {}},
            created_at=now,
            updated_at=now,
        )
    )

    env.active_user["user"] = env.dpa_student
    res = env.client.get("/api/v1/student/recommendations?subject=Physics")
    assert res.status_code == 200
    recs = res.json()
    assert len(recs) >= 3
    # Optics is weak (0% accuracy vs 100% in Electrostatics), so Optics questions are boosted
    top_chapters = [r["chapter"] for r in recs[:2]]
    assert all(ch == "Optics" for ch in top_chapters)
    assert "Warm-start: covers weak topic(s)" in recs[0]["reason"]


def test_practice_check_auto_scores_records_interaction_and_invalidates_cache(env, monkeypatch):
    invalidated: list[str] = []

    async def spy_student_changed(student_id):
        invalidated.append(str(student_id))

    monkeypatch.setattr(cp, "student_changed", spy_student_changed)
    env.active_user["user"] = env.dpa_student

    # Correct answer using letter "A" (index 0)
    ok = env.client.post(
        "/api/v1/student/practice/check",
        json={"question_id": str(env.q_electro_mcq.id), "selected_option": "A", "time_sec": 12.5},
    )
    assert ok.status_code == 200
    body = ok.json()
    assert body["is_correct"] is True
    assert body["awarded_marks"] == 1
    assert body["max_marks"] == 1
    assert body["correct_option"] == 0
    assert "Snell" not in body["explanation"]
    assert "Electric flux" in body["explanation"]
    assert str(env.dpa_student.id) in invalidated

    # Wrong answer on Optics MCQ using index 2
    wrong = env.client.post(
        "/api/v1/student/practice/check",
        json={"question_id": str(env.q_optics.id), "selected_option": 2, "time_sec": 20.0},
    )
    assert wrong.status_code == 200
    assert wrong.json()["is_correct"] is False
    assert wrong.json()["awarded_marks"] == 0
    assert wrong.json()["correct_option"] == 0

    # Non-1-mark subjective question is rejected
    bad = env.client.post(
        "/api/v1/student/practice/check",
        json={"question_id": str(env.q_optics_hard.id), "selected_option": 0},
    )
    assert bad.status_code == 422

    # Practice interaction now feeds warm-start recommendations and performance
    recs = env.client.get("/api/v1/student/recommendations?subject=Physics").json()
    assert recs[0]["chapter"] == "Optics"

    perf = env.client.get("/api/v1/student/performance").json()
    assert perf["total_attempts"] == 0
    assert perf["overall_accuracy_percent"] == 0.0
    assert perf["subject_accuracy"] == [
        {"subject": "Physics", "attempts": 2, "correct": 1, "accuracy_percent": 50.0}
    ]
    assert perf["chapter_accuracy"] == [
        {"subject": "Physics", "chapter": "Electrostatics", "attempts": 1, "correct": 1, "accuracy_percent": 100.0},
        {"subject": "Physics", "chapter": "Optics", "attempts": 1, "correct": 0, "accuracy_percent": 0.0},
    ]


def test_practice_check_enforces_student_role_and_tenant_isolation(env):
    # Teacher cannot use student practice endpoint
    env.active_user["user"] = env.dpa_teacher
    forbidden = env.client.post(
        "/api/v1/student/practice/check",
        json={"question_id": str(env.q_optics.id), "selected_option": 0},
    )
    assert forbidden.status_code == 403

    # Foreign school student cannot access DPA question
    env.active_user["user"] = env.sxh_student
    not_found = env.client.post(
        "/api/v1/student/practice/check",
        json={"question_id": str(env.q_optics.id), "selected_option": 0},
    )
    assert not_found.status_code == 404
