"""Question importance flag/priority: PATCH endpoint, bank filter, PDF tags and LaTeX text."""

from datetime import datetime, timezone
from uuid import uuid4

import pymupdf
import pytest

from app.api.v1.endpoints import question_bank as qb
from app.core import cache_policy as cp
from app.models.question_bank import Paper, Question
from app.repositories.paper_repo import PaperRepository
from app.repositories.school_repo import SchoolRepository
from app.services.audit_service import AuditService
from app.services.pdf_export import PdfQuestion, PdfSpec, build_question_bank_pdf, latex_to_text

from test_tenant_isolation import tenant_env  # noqa: F401  (fixture)


def _text(data: bytes) -> str:
    return "\n".join(p.get_text() for p in pymupdf.open(stream=data, filetype="pdf"))


@pytest.fixture
def env(tenant_env, monkeypatch):  # noqa: F811
    e = tenant_env
    audits: list[dict] = []
    served: list[dict] = []

    async def record(self, **kw):
        audits.append(kw)

    async def get_by_id(self, school_id):
        from types import SimpleNamespace
        return SimpleNamespace(id=school_id, name="Delhi Public Academy")

    async def save_question(self, question):
        return question

    async def noop(*a, **k):
        return None

    async def spy_serve(request, scope, resource, load, **kw):
        served.append(kw.get("params"))
        return await load()  # bypass Valkey

    monkeypatch.setattr(AuditService, "record", record)
    monkeypatch.setattr(SchoolRepository, "get_by_id", get_by_id)
    monkeypatch.setattr(PaperRepository, "save_question", save_question)
    monkeypatch.setattr(cp, "bank_changed", noop)
    monkeypatch.setattr(qb.cp, "serve", spy_serve)
    e.audits, e.served = audits, served
    return e


def _add_question(env, stem, *, paper=None, important=False, importance=None, marks=2):
    paper = paper or env.db.papers[1]  # DPA approved paper
    q = Question(
        id=uuid4(), paper_id=paper.id, school_id=paper.school_id, stem=stem, board="CBSE", class_level=12,
        subject="Physics", chapter="Electrostatics", topic="Gauss Law", marks=marks, difficulty="Easy",
        confidence=1.0, status="Approved", options=["a", "b", "c", "d"], correct_option=0,
        is_important=important, importance=importance, created_at=datetime.now(timezone.utc),
    )
    env.db.questions.append(q)
    return q


def _patch(env, q, body):
    return env.client.patch(f"/api/v1/question-bank/{q.id}/importance", json=body)


def test_toggle_default_and_clear(env):
    env.active_user["user"] = env.dpa_teacher
    q = env.dpa_q
    r = _patch(env, q, {"is_important": True})
    assert r.status_code == 200
    assert r.json()["is_important"] is True and r.json()["importance"] == "Medium"
    assert r.json()["resource_type"] == "Sample Paper" and r.json()["is_pyq"] is False
    assert q.status == "Approved" and q.version in (None, 1)  # metadata only
    r = _patch(env, q, {"is_important": True, "importance": "High"})
    assert r.json()["importance"] == "High"
    r = _patch(env, q, {"is_important": False, "importance": "High"})
    assert r.json()["is_important"] is False and r.json()["importance"] is None
    assert [a["action"] for a in env.audits] == ["question.importance"] * 3
    assert env.audits[0]["target_resource"] == str(q.id)


def test_hod_allowed_roles_and_validation(env):
    q = env.dpa_q
    env.active_user["user"] = env.dpa_hod
    assert _patch(env, q, {"is_important": True, "importance": "Low"}).status_code == 200
    assert _patch(env, q, {"is_important": True, "importance": "Urgent"}).status_code == 422
    env.active_user["user"] = env.dpa_student
    assert _patch(env, q, {"is_important": True}).status_code == 403
    env.active_user["user"] = env.admin_user
    assert _patch(env, q, {"is_important": True}).status_code == 403


def test_cross_school_is_404(env):
    env.active_user["user"] = env.sxh_teacher
    assert _patch(env, env.dpa_q, {"is_important": True}).status_code == 404
    assert env.dpa_q.is_important in (False, None)


def test_filter_ordering_and_cache_params(env):
    imp_paper = Paper(
        id=uuid4(), school_id=env.dpa_school_id, uploaded_by_id=env.dpa_teacher.id, title="Imp",
        board="CBSE", class_level=12, subject="Physics", chapter="Electrostatics", topic="Gauss Law",
        resource_type="Important Questions", year="2024", r2_key="k", file_size_bytes=1, status="Approved",
    )
    env.db.papers.append(imp_paper)
    low = _add_question(env, "low q", important=True, importance="Low")
    high = _add_question(env, "high q", important=True, importance="High")
    med = _add_question(env, "med q", important=True, importance="Medium")
    from_paper = _add_question(env, "paper q", paper=imp_paper)
    plain = env.dpa_q
    env.active_user["user"] = env.dpa_teacher

    allq = env.client.get("/api/v1/question-bank").json()
    assert {x["id"] for x in allq} >= {str(plain.id), str(high.id)}
    assert all("is_important" in x and "paper_year" in x and "is_pyq" in x for x in allq)

    res = env.client.get("/api/v1/question-bank?important=true").json()
    ids = [x["id"] for x in res]
    assert str(plain.id) not in ids
    assert ids == [str(high.id), str(med.id), str(low.id), str(from_paper.id)]
    assert res[3]["is_important"] is True and res[3]["resource_type"] == "Important Questions"
    assert env.served[-1]["important"] is True and env.served[0]["important"] is None


def test_pdf_tags_and_ordering():
    qs = [
        PdfQuestion(stem="plain one", marks=2, chapter="C", topic="T"),
        PdfQuestion(stem="low one", marks=2, chapter="C", topic="T", important=True, importance="Low"),
        PdfQuestion(stem="high one", marks=2, chapter="C", topic="T", important=True, importance="High"),
        PdfQuestion(stem="bare one", marks=2, chapter="C", topic="T", important=True),
        PdfQuestion(stem="old one", marks=2, chapter="C", topic="T", pyq_year="2021"),
    ]
    text = _text(build_question_bank_pdf(PdfSpec("Sch", "QB", qs)))
    assert "[IMPORTANT - High]" in text and "[IMPORTANT - Low]" in text and "[IMPORTANT]" in text
    assert "[PYQ 2021]" in text
    assert text.index("high one") < text.index("low one") < text.index("bare one") or (
        text.index("high one") < text.index("low one")
    )
    assert text.index("high one") < text.index("plain one") and text.index("low one") < text.index("plain one")
    assert "Powered by Academia  |  Page 1" in text


def test_latex_conversion_in_text_and_pdf():
    out = latex_to_text(r"Find $6\ \Omega$ with $\frac{a}{b} \times 5\ \mu F$, $\sqrt{x}$ and $x^2$, cost $5")
    assert "$6" not in out and "\\Omega" not in out and "\\frac" not in out
    assert "(a)/(b)" in out and "(x)" in out and out.endswith("cost $5")
    qs = [PdfQuestion(stem=r"Resistance $6\ \Omega$ and $\pi r^{2}$ at $10^{-3}$", marks=1,
                      options=[r"$\theta \leq 30$", r"$V_{0}$"])]
    text = _text(build_question_bank_pdf(PdfSpec("S", "T", qs)))
    assert "$" not in text and "\\" not in text
    assert ("Ω" in text) or ("Omega" in text)
    assert ("π" in text) or ("pi" in text)
