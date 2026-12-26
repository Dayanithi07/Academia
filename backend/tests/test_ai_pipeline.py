"""Upload classification, scanned/image files, duplicate pairs, paging, delete and the syllabus endpoint.
All fakes: no database, storage, OCR binary or network."""

from datetime import datetime, timezone
import asyncio
from types import SimpleNamespace
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.dialects import postgresql

from app.main import app  # first: it puts the repo root (ai_engine) on sys.path
from app.api.v1.endpoints import teacher_papers
from app.dependencies.auth import CurrentUser, get_current_user, get_tenant_db
from app.models.question_bank import DuplicateFlag, Paper, Question
from app.repositories.paper_repo import PaperRepository
from app.services import paper_service
from app.services.extraction import ExtractionError, parse_with_rules
from app.services.paper_service import PaperService

SCHOOL = uuid4()
USER = CurrentUser(user_id=str(uuid4()), school_id=str(SCHOOL), role="Teacher")
PNG = b"\x89PNG\r\n\x1a\n" + b"0" * 64
GAUSS = "State Gauss law and find the electric flux through a closed gaussian surface."


class FakeDB:
    def __init__(self):
        self.added: list = []

    def add(self, obj):
        self.added.append(obj)

    async def commit(self):
        return None

    async def refresh(self, obj):
        return obj


@pytest.fixture
def client():
    db = FakeDB()

    async def user():
        return USER

    async def tenant_db():
        yield db

    app.dependency_overrides[get_current_user] = user
    app.dependency_overrides[get_tenant_db] = tenant_db
    # the role guard resolves the user through get_current_user as well
    c = TestClient(app)
    c.fake_db = db
    yield c
    app.dependency_overrides.clear()


def _form(**extra):
    return {"title": "T", "board": "CBSE", "class_level": "12", "subject": "Physics", "chapter": "Optics", **extra}


@pytest.fixture
def upload_env(monkeypatch):
    created = []

    async def create_paper(self, paper):
        paper.id = uuid4()
        paper.visibility, paper.admin_approval_status = "Private", "None"
        paper.created_at = paper.updated_at = datetime.now(timezone.utc)
        created.append(paper)
        return paper

    async def noop(*a, **k):
        return None

    monkeypatch.setattr(PaperRepository, "create_paper", create_paper)
    monkeypatch.setattr(PaperService, "_flag_text_duplicates", noop)
    monkeypatch.setattr(teacher_papers, "upload_to_r2", lambda *a, **k: "schools/x/papers/1.pdf")
    monkeypatch.setattr(teacher_papers.cp, "papers_changed", noop)
    return created


def test_upload_uses_confident_prediction_and_keeps_form_values_otherwise(client, monkeypatch, upload_env):
    found = [
        {"stem": GAUSS, "options": None, "correct_option": None, "marks": 3, "confidence": 0.7},
        {"stem": "Zzzz qqqq xxxx wwww?", "options": None, "correct_option": None, "marks": 1, "confidence": 0.9},
    ]
    seen = {}
    monkeypatch.setattr(teacher_papers, "extract_questions", lambda content, mime: seen.update(mime=mime) or found)
    res = client.post("/api/v1/teacher/papers/upload", data=_form(topic="Lenses"),
                      files={"file": ("p.png", PNG, "image/png")})
    assert res.status_code == 200, res.text
    assert seen["mime"] == "image/png"  # images are accepted and handed to extraction
    first, second = [o for o in client.fake_db.added if isinstance(o, Question)]
    assert first.chapter == "Electric Charges and Fields" and first.topic == "Gauss's Law"
    assert 0.0 < first.confidence <= 0.7  # min(extraction, classifier)
    assert (second.chapter, second.topic) == ("Optics", "Lenses")  # weak prediction -> form values
    assert second.confidence <= 0.9


def test_classifier_failure_never_fails_the_upload(client, monkeypatch, upload_env):
    from app.services import classification

    class Boom:
        def classify(self, *a, **k):
            raise RuntimeError("model exploded")

    monkeypatch.setattr(classification, "_classifier", Boom())
    found = [{"stem": GAUSS, "options": None, "correct_option": None, "marks": 3, "confidence": 0.7}]
    monkeypatch.setattr(teacher_papers, "extract_questions", lambda content, mime: found)
    res = client.post("/api/v1/teacher/papers/upload", data=_form(),
                      files={"file": ("p.png", PNG, "image/png")})
    assert res.status_code == 200
    (question,) = [o for o in client.fake_db.added if isinstance(o, Question)]
    assert question.chapter == "Optics" and question.confidence == 0.7


def test_unreadable_scan_returns_clear_422(client, monkeypatch, upload_env):
    def unreadable(content, mime):
        raise ExtractionError("No text could be read from this file.")

    monkeypatch.setattr(teacher_papers, "extract_questions", unreadable)
    res = client.post("/api/v1/teacher/papers/upload", data=_form(), files={"file": ("p.png", PNG, "image/png")})
    assert res.status_code == 422 and "No text could be read" in res.json()["detail"]
    assert upload_env == []  # no paper row was created


def test_rule_parser_returns_source_page():
    pages = ["1. State Ohm's law for a conductor. [2]", "2. Define resistivity of a material. [1]"]
    assert [q["source_page"] for q in parse_with_rules(pages)] == [1, 2]


# ---- duplicates --------------------------------------------------------------------------------
class DupRepo:
    def __init__(self, paper_qs, other_qs, flags):
        self.paper_qs, self.other_qs, self.flags = paper_qs, other_qs, flags
        self.db = SimpleNamespace(add=self.flags.append, execute=self._execute)

    async def list_paper_questions(self, paper_id, school_id=None):
        return self.paper_qs

    async def _execute(self, stmt):
        rows = self.other_qs if "questions" in str(stmt).split("FROM")[1][:20] else self.flags
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: list(rows)))


def _q(stem, minute):
    return SimpleNamespace(id=uuid4(), stem=stem, created_at=datetime(2025, 1, 1, 0, minute, tzinfo=timezone.utc))


def test_two_near_identical_questions_in_one_paper_get_exactly_one_flag():
    asyncio.run(_test_two_near_identical_questions_in_one_paper_get_exactly_one_flag())


async def _test_two_near_identical_questions_in_one_paper_get_exactly_one_flag():
    a, b, c = _q("State Ohm's law for a metallic conductor.", 1), _q("State Ohm law for a metallic conductor", 2), _q("Draw the human heart.", 3)
    flags: list = []
    service = PaperService.__new__(PaperService)
    service.repo = DupRepo([b, c, a], [], flags)
    await service._flag_text_duplicates(uuid4(), SCHOOL)
    assert len(flags) == 1
    flag = flags[0]
    assert (flag.source_question_id, flag.candidate_question_id) == (a.id, b.id) and flag.resolution == "Pending"
    # a second run must not create the mirrored or repeated flag
    existing = [SimpleNamespace(source_question_id=f.source_question_id, candidate_question_id=f.candidate_question_id) for f in flags]
    service.repo = DupRepo([a, b, c], [], existing)
    before = len(existing)
    await service._flag_text_duplicates(uuid4(), SCHOOL)
    assert len(existing) == before


def test_new_questions_are_also_compared_with_existing_school_questions():
    asyncio.run(_test_new_questions_are_also_compared_with_existing_school_questions())


async def _test_new_questions_are_also_compared_with_existing_school_questions():
    new = _q("Define electric potential at a point.", 1)
    old = _q("Define electric potential at a point", 0)
    flags: list = []
    service = PaperService.__new__(PaperService)
    service.repo = DupRepo([new], [old], flags)
    await service._flag_text_duplicates(uuid4(), SCHOOL)
    assert [(f.source_question_id, f.candidate_question_id) for f in flags] == [(old.id, new.id)]


# ---- paging + delete ---------------------------------------------------------------------------
def test_list_papers_pushes_limit_and_offset_into_sql():
    asyncio.run(_test_list_papers_pushes_limit_and_offset_into_sql())


async def _test_list_papers_pushes_limit_and_offset_into_sql():
    captured = []

    async def execute(stmt):
        captured.append(str(stmt.compile(dialect=postgresql.dialect())))
        return SimpleNamespace(scalars=lambda: SimpleNamespace(all=lambda: []))

    repo = PaperRepository(SimpleNamespace(execute=execute))
    await repo.list_papers(school_id=SCHOOL, limit=20, offset=40)
    assert "LIMIT" in captured[0] and "OFFSET" in captured[0]
    await repo.list_papers(school_id=SCHOOL)
    assert "LIMIT" not in captured[1]


def _paper(status, school=SCHOOL):
    return Paper(id=uuid4(), school_id=school, title="Mock", status=status)


@pytest.fixture
def delete_env(monkeypatch):
    state = {"deleted": [], "audit": [], "papers": {}}

    async def get_paper(self, paper_id, school_id=None):
        return state["papers"].get(paper_id)

    async def delete_paper(self, paper_id, school_id):
        state["deleted"].append(paper_id)

    async def record(self, **kw):
        state["audit"].append(kw)

    async def actor(db, user_id):
        return "Teacher One"

    monkeypatch.setattr(PaperRepository, "get_paper", get_paper)
    monkeypatch.setattr(PaperRepository, "delete_paper", delete_paper)
    monkeypatch.setattr(teacher_papers.AuditService, "record", record)
    monkeypatch.setattr(teacher_papers, "resolve_actor_name", actor)
    return state


@pytest.mark.parametrize("status", ["Draft", "Rejected"])
def test_delete_allowed_for_draft_or_rejected_and_audited(client, delete_env, status):
    paper = _paper(status)
    delete_env["papers"][paper.id] = paper
    res = client.delete(f"/api/v1/teacher/papers/{paper.id}")
    assert res.status_code == 200 and delete_env["deleted"] == [paper.id]
    assert delete_env["audit"][0]["action"] == "paper.delete"


@pytest.mark.parametrize("status", ["Submitted", "Approved"])
def test_delete_blocked_for_submitted_or_approved(client, delete_env, status):
    paper = _paper(status)
    delete_env["papers"][paper.id] = paper
    assert client.delete(f"/api/v1/teacher/papers/{paper.id}").status_code == 409
    assert delete_env["deleted"] == []


def test_delete_other_school_paper_is_404(client, delete_env):
    paper = _paper("Draft", school=uuid4())
    delete_env["papers"][paper.id] = paper
    assert client.delete(f"/api/v1/teacher/papers/{paper.id}").status_code == 404
    assert delete_env["deleted"] == []


# ---- syllabus endpoint -------------------------------------------------------------------------
def test_syllabus_endpoint_serves_tree_with_etag(client):
    res = client.get("/api/v1/syllabus")
    assert res.status_code == 200
    body = res.json()
    assert "Gauss's Law" in body["boards"]["CBSE"]["12"]["Physics"]["Electric Charges and Fields"]
    assert "keywords" not in res.text
    assert "max-age" in res.headers["cache-control"]
    again = client.get("/api/v1/syllabus", headers={"If-None-Match": res.headers["etag"]})
    assert again.status_code == 304


def test_syllabus_requires_authentication():
    assert TestClient(app).get("/api/v1/syllabus").status_code in (401, 403)
