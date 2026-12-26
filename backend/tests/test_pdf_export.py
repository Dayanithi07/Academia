from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import uuid4

import pymupdf
import pytest

from app.models.governance import ContentGrant
from app.models.question_bank import Paper, Question
from app.repositories.paper_repo import PaperRepository
from app.repositories.school_repo import SchoolRepository
from app.services.pdf_export import PdfQuestion, PdfSpec, build_question_bank_pdf

from test_tenant_isolation import tenant_env  # noqa: F401  (fixture)


def _text(data: bytes) -> str:
    doc = pymupdf.open(stream=data, filetype="pdf")
    return "\n".join(p.get_text() for p in doc)


@pytest.fixture
def env(tenant_env, monkeypatch):  # noqa: F811
    e = tenant_env
    names = {e.dpa_school_id: "Delhi Public Academy", e.sxh_school_id: "St Xavier High"}

    async def get_by_id(self, school_id):
        return SimpleNamespace(id=school_id, name=names[school_id])

    monkeypatch.setattr(SchoolRepository, "get_by_id", get_by_id)

    # topic-aware fake: mimic repo filters on class/chapter/subject too
    async def list_approved(self, *, board=None, class_level=None, subject=None, chapter=None,
                            difficulty=None, school_id=None, school_ids=None):
        rows = [q for q in e.db.questions if q.status == "Approved"]
        if school_ids is not None:
            rows = [q for q in rows if q.school_id in school_ids]
        if subject:
            rows = [q for q in rows if q.subject == subject]
        return rows

    monkeypatch.setattr(PaperRepository, "list_approved_questions", list_approved)
    return e


def test_pdf_bytes_watermark_footer_and_sections():
    qs = [
        PdfQuestion(stem="Define <b>flux</b> & field", marks=2, chapter="Electrostatics", topic="Gauss Law",
                    difficulty="Easy", important=True, options=["a", "b", "c", "d"], correct_option=2),
        PdfQuestion(stem="State Coulomb's law", marks=1, chapter="Electrostatics", topic="Coulomb", pyq_year="2023"),
    ]
    data = build_question_bank_pdf(PdfSpec("Test School", "Question Bank", qs, subject="Physics", class_level=12))
    assert data.startswith(b"%PDF")
    text = _text(data)
    assert "Powered by Academia  |  Page 1" in text
    assert "Test School" in text
    assert "Topic: Coulomb" in text and "Topic: Gauss Law" in text
    assert text.index("Coulomb") < text.index("Gauss Law")
    assert "1 mark" in text and "2 marks" in text
    assert "IMPORTANT" in text and "PYQ 2023" in text
    assert "<b>flux</b>" in text  # escaped, shown literally
    assert "Answer:" not in text


def test_answers_only_when_requested():
    q = [PdfQuestion(stem="Q", marks=1, options=["a", "b"], correct_option=1)]
    text = _text(build_question_bank_pdf(PdfSpec("S", "T", q, include_answers=True)))
    assert "Answer: B" in text


def test_bank_export_scoping_and_student_answers(env):
    env.active_user["user"] = env.dpa_student
    res = env.client.get("/api/v1/question-bank/export.pdf?include_answers=true")
    assert res.status_code == 200
    assert res.headers["content-type"] == "application/pdf"
    assert res.headers["cache-control"] == "private, no-store"
    assert "inline" in res.headers["content-disposition"]
    assert res.content.startswith(b"%PDF")
    text = _text(res.content)
    assert "Gauss" in text and "integral" not in text
    assert "Delhi Public Academy" in text
    assert "Answer:" not in text

    env.active_user["user"] = env.dpa_teacher
    text = _text(env.client.get("/api/v1/question-bank/export.pdf?include_answers=true").content)
    assert "Answer:" in text


def test_bank_export_grant_and_topic_filter(env):
    env.db.grants.append(ContentGrant(
        id=uuid4(), source_school=str(env.sxh_school_id), target_school=str(env.dpa_school_id),
        active=True, expires_at=datetime.now(timezone.utc) + timedelta(days=5),
    ))
    env.active_user["user"] = env.dpa_teacher
    text = _text(env.client.get("/api/v1/question-bank/export.pdf").content)
    assert "Gauss" in text and "integral" in text

    only = env.client.get("/api/v1/question-bank/export.pdf?topic=integrals")
    assert "integral" in _text(only.content) and "Gauss" not in _text(only.content)

    none = env.client.get("/api/v1/question-bank/export.pdf?topic=nothing")
    assert none.status_code == 404


def test_preview_pdf_is_school_scoped(env):
    paper = Paper(
        id=uuid4(), school_id=env.dpa_school_id, uploaded_by_id=env.dpa_teacher.id, title="Draft Paper",
        board="CBSE", class_level=12, subject="Physics", chapter="Optics", topic="Ray",
        resource_type="Important Questions", year="2024", r2_key="k", file_size_bytes=1, status="Draft",
    )
    env.db.papers.append(paper)
    env.db.questions.append(Question(
        id=uuid4(), paper_id=paper.id, school_id=env.dpa_school_id, stem="Draft question one",
        board="CBSE", class_level=12, subject="Physics", chapter="Optics", topic="Ray", marks=3,
        difficulty="Hard", confidence=1.0, status="Draft", options=["w", "x", "y", "z"], correct_option=1,
    ))
    env.active_user["user"] = env.dpa_teacher
    res = env.client.get(f"/api/v1/teacher/papers/{paper.id}/preview.pdf")
    assert res.status_code == 200 and res.content.startswith(b"%PDF")
    text = _text(res.content)
    assert "Draft preview" in text and "Draft question one" in text and "Answer: B" in text

    env.active_user["user"] = env.sxh_teacher
    assert env.client.get(f"/api/v1/teacher/papers/{paper.id}/preview.pdf").status_code == 404
    env.active_user["user"] = env.dpa_student
    assert env.client.get(f"/api/v1/teacher/papers/{paper.id}/preview.pdf").status_code == 403
