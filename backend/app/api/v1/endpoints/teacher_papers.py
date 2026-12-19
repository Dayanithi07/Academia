from uuid import UUID
from fastapi import APIRouter, Depends, File, Form, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.models.question_bank import Paper
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import PaperOut, QuestionCreate, QuestionOut, QuestionUpdate
from app.services.celery_dispatch import dispatch_ingest_paper
from app.services.paper_service import PaperService
from app.services.storage_r2 import upload_to_r2

router = APIRouter(
    prefix="/teacher",
    tags=["Teacher Papers"],
    dependencies=[Depends(require_roles("Teacher", "HOD"))],
)


@router.post("/papers/upload", response_model=PaperOut)
async def upload_paper(
    file: UploadFile = File(...),
    title: str = Form(...),
    board: str = Form(...),
    class_level: int = Form(...),
    subject: str = Form(...),
    chapter: str = Form(...),
    topic: str | None = Form(default=None),
    resource_type: str = Form(default="Previous Year Paper"),
    year: str = Form(default="2025"),
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    content = await file.read()
    r2_key = upload_to_r2(
        content=content,
        filename=file.filename or "paper.pdf",
        school_id=current_user.school_id,
    )
    paper = Paper(
        school_id=UUID(current_user.school_id),
        uploaded_by_id=UUID(current_user.user_id),
        title=title,
        board=board,
        class_level=class_level,
        subject=subject,
        chapter=chapter,
        topic=topic,
        resource_type=resource_type,
        year=year,
        r2_key=r2_key,
        file_size_bytes=len(content),
        status="Draft",
    )
    created = await PaperRepository(db).create_paper(paper)
    try:
        dispatch_ingest_paper(str(created.id), r2_key, current_user.school_id)
    except Exception:
        pass
    return created


@router.get("/papers", response_model=list[PaperOut])
async def list_my_papers(db: AsyncSession = Depends(get_tenant_db)):
    return await PaperRepository(db).list_papers()


@router.get("/papers/{paper_id}/questions", response_model=list[QuestionOut])
async def get_paper_questions(paper_id: UUID, db: AsyncSession = Depends(get_tenant_db)):
    return await PaperRepository(db).list_paper_questions(paper_id)


@router.patch("/questions/{question_id}", response_model=QuestionOut)
async def update_extracted_question(
    question_id: UUID,
    body: QuestionUpdate,
    db: AsyncSession = Depends(get_tenant_db),
):
    return await PaperService(db).update_question(question_id, body)


@router.post("/papers/{paper_id}/questions", response_model=QuestionOut)
async def add_missing_question(
    paper_id: UUID,
    body: QuestionCreate,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await PaperService(db).add_question(
        paper_id, UUID(current_user.school_id), body
    )


@router.post("/papers/{paper_id}/submit", response_model=PaperOut)
async def submit_paper_to_hod(
    paper_id: UUID, db: AsyncSession = Depends(get_tenant_db)
):
    return await PaperService(db).submit_paper(paper_id)
