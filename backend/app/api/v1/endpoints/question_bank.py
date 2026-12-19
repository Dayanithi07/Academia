from uuid import UUID
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import CurrentUser, get_current_user, get_tenant_db
from app.models.governance import TakedownRequest
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import QuestionOut, TakedownSubmitRequest

router = APIRouter(prefix="/question-bank", tags=["Approved Question Bank"])


@router.get("", response_model=list[QuestionOut])
async def browse_approved_bank(
    board: str | None = None,
    class_level: int | None = None,
    subject: str | None = None,
    chapter: str | None = None,
    difficulty: str | None = None,
    db: AsyncSession = Depends(get_tenant_db),
):
    return await PaperRepository(db).list_approved_questions(
        board=board,
        class_level=class_level,
        subject=subject,
        chapter=chapter,
        difficulty=difficulty,
    )


@router.post("/{question_id}/takedown-request")
async def request_takedown(
    question_id: UUID,
    body: TakedownSubmitRequest,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
):
    req = TakedownRequest(
        title=f"Question {question_id}",
        short_title=f"Q-{str(question_id)[:6]}",
        source_school=current_user.school_id,
        uploader=current_user.user_id,
        reason=body.reason,
        status="Pending",
    )
    db.add(req)
    await db.commit()
    await db.refresh(req)
    return req
