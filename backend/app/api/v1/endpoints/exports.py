"""PDF exports: filtered question bank and teacher paper preview."""

import re
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints.question_bank import (
    PYQ_PAPER_TYPE,
    filter_by_topics,
    is_important_question,
    load_allowed_school_ids,
)
from app.dependencies.auth import CurrentUser, get_current_user, get_tenant_db, require_roles
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.paper_repo import PaperRepository
from app.repositories.school_repo import SchoolRepository
from app.services.pdf_export import (
    PdfQuestion,
    PdfSpec,
    build_question_bank_pdf,
    stamp_pdf_watermark,
)
from app.services.storage_r2 import download_from_r2

router = APIRouter(tags=["PDF Export"])

ANSWER_ROLES = {"Teacher", "HOD", "Admin"}


def _filename(*parts: object) -> str:
    raw = "_".join(str(p) for p in parts if p)
    return (re.sub(r"[^A-Za-z0-9_.-]+", "_", raw).strip("_")[:80] or "question_bank") + ".pdf"


def _pdf_response(data: bytes, filename: str) -> Response:
    return Response(
        content=data,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'inline; filename="{filename}"',
            "Cache-Control": "private, no-store",
        },
    )


def _to_pdf_questions(questions, papers) -> list[PdfQuestion]:
    out = []
    for q in questions:
        paper = papers.get(q.paper_id)
        rtype = paper.resource_type if paper else None
        out.append(
            PdfQuestion(
                stem=q.stem,
                marks=q.marks,
                chapter=q.chapter,
                topic=q.topic,
                difficulty=q.difficulty,
                options=list(q.options) if q.options else None,
                correct_option=q.correct_option,
                important=is_important_question(q, paper),
                importance=q.importance if q.is_important else None,
                pyq_year=(paper.year or None) if rtype == PYQ_PAPER_TYPE and paper else None,
            )
        )
    return out


async def _school_name(db: AsyncSession, school_id: str) -> str:
    school = await SchoolRepository(db).get_by_id(UUID(school_id))
    return school.name if school else "Academia"


@router.get("/question-bank/export.pdf")
async def export_question_bank_pdf(
    board: str | None = None,
    class_level: int | None = None,
    subject: str | None = None,
    chapter: str | None = None,
    difficulty: str | None = None,
    topic: list[str] | None = Query(default=None),
    include_answers: bool = False,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
):
    answers = include_answers and current_user.role in ANSWER_ROLES
    allowed = await load_allowed_school_ids(current_user, GovernanceRepository(db))
    repo = PaperRepository(db)
    questions = await repo.list_approved_questions(
        board=board, class_level=class_level, subject=subject, chapter=chapter,
        difficulty=difficulty, school_ids=allowed,
    )
    questions = filter_by_topics(questions, topic)
    if not questions:
        raise HTTPException(status_code=404, detail="No approved questions match the selection")
    papers = await repo.get_papers_by_ids(list({q.paper_id for q in questions}))
    filters = {"Board": board, "Chapter": chapter, "Difficulty": difficulty}
    if topic:
        filters["Topics"] = ", ".join(t for t in topic if t.strip())
    spec = PdfSpec(
        school_name=await _school_name(db, current_user.school_id),
        title="Question Bank",
        questions=_to_pdf_questions(questions, papers),
        subject=subject,
        class_level=class_level,
        filters={k: v for k, v in filters.items() if v},
        include_answers=answers,
    )
    data = await run_in_threadpool(build_question_bank_pdf, spec)
    return _pdf_response(data, _filename("question_bank", subject, class_level and f"class{class_level}"))


@router.get("/teacher/papers/{paper_id}/preview.pdf")
async def preview_paper_pdf(
    paper_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)
    repo = PaperRepository(db)
    paper = await repo.get_paper(paper_id, school_id=school_id)
    if not paper or paper.school_id != school_id:
        raise HTTPException(status_code=404, detail="Paper not found")
    questions = await repo.list_paper_questions(paper_id, school_id=school_id)
    if not questions:
        raise HTTPException(status_code=404, detail="Paper has no questions to preview")
    spec = PdfSpec(
        school_name=await _school_name(db, current_user.school_id),
        title=paper.title,
        questions=_to_pdf_questions(questions, {paper.id: paper}),
        subject=paper.subject,
        class_level=paper.class_level,
        filters={"Board": paper.board, "Type": paper.resource_type, "Year": paper.year},
        include_answers=True,
        note=f"Draft preview - status: {paper.status}",
    )
    data = await run_in_threadpool(build_question_bank_pdf, spec)
    return _pdf_response(data, _filename("preview", paper.title))


@router.get("/question-bank/resources/{paper_id}/file.pdf")
async def download_resource_pdf(
    paper_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Stream an uploaded Sample Question Paper or Study Material PDF with school watermark & footer."""
    paper = await PaperRepository(db).get_paper(paper_id)
    if not paper:
        raise HTTPException(status_code=404, detail="Resource not found")
    caller_school_id = UUID(current_user.school_id)
    if paper.school_id != caller_school_id:
        allowed = await load_allowed_school_ids(current_user, GovernanceRepository(db))
        if paper.school_id not in allowed or paper.status != "Approved":
            raise HTTPException(status_code=404, detail="Resource not found")
    elif current_user.role == "Student" and paper.status != "Approved":
        raise HTTPException(status_code=404, detail="Resource not found")

    raw = await run_in_threadpool(download_from_r2, paper.r2_key)
    school_name = await _school_name(db, str(paper.school_id))
    stamped = await run_in_threadpool(stamp_pdf_watermark, raw, school_name)
    return _pdf_response(stamped, _filename("resource", paper.title))
