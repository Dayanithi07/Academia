from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy as cp
from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.paper_repo import PaperRepository
from app.services.student_analytics import StudentAnalyticsService, _normalize_option

router = APIRouter(
    prefix="/student",
    tags=["Student Analytics & Recommendations"],
    dependencies=[Depends(require_roles("Student"))],
)


class PracticeCheckRequest(BaseModel):
    question_id: UUID
    selected_option: int | str
    time_sec: float = Field(default=0.0, ge=0.0, le=3600.0)


@router.get("/performance")
async def get_student_performance(
    request: Request,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    async def load():
        return await StudentAnalyticsService(db).performance(
            student_id=UUID(current_user.user_id),
            school_id=UUID(current_user.school_id),
        )

    return await cp.serve(
        request, cp.user_scope(current_user.user_id), cp.STUDENT, load, params={"v": "performance"}
    )


@router.get("/recommendations")
async def get_ai_recommendations(
    request: Request,
    current_user: CurrentUser = Depends(require_roles("Student")),
    subject: str | None = None,
    db: AsyncSession = Depends(get_tenant_db),
):
    async def load():
        return await StudentAnalyticsService(db).recommendations(
            student_id=UUID(current_user.user_id),
            school_id=UUID(current_user.school_id),
            subject=subject,
        )

    # The approved bank also feeds recommendations, so a bank change must clear them too: the
    # key is tagged with the school's bank as well as the student.
    scope = cp.user_scope(current_user.user_id)
    return await cp.serve(
        request, scope, cp.STUDENT, load,
        params={"v": "recommendations", "subject": subject},
        tags=[(scope, cp.STUDENT), (current_user.school_id, cp.BANK)],
    )


@router.post("/practice/check")
async def check_practice_mcq(
    body: PracticeCheckRequest,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Auto-check a 1-mark MCQ in practice mode, record the interaction, and clear student cache."""
    selected = _normalize_option(body.selected_option)
    if selected is None:
        raise HTTPException(status_code=422, detail="selected_option must be an option index (0-3) or letter (A-D)")

    school_id = UUID(current_user.school_id)
    question = await PaperRepository(db).get_question(body.question_id, school_id=school_id)
    if not question or question.status != "Approved":
        raise HTTPException(status_code=404, detail="Question not found")
    if question.marks != 1 or not question.options or question.correct_option is None:
        raise HTTPException(
            status_code=422,
            detail="Only 1-mark multiple-choice questions can be auto-checked",
        )
    if selected >= len(question.options):
        raise HTTPException(status_code=422, detail="selected_option is out of range for this question")

    is_correct = selected == question.correct_option
    await StudentAnalyticsService(db).record_practice_interaction(
        student_id=UUID(current_user.user_id),
        question_id=question.id,
        is_correct=is_correct,
        time_sec=body.time_sec,
    )
    await cp.student_changed(current_user.user_id)

    return {
        "question_id": str(question.id),
        "selected_option": selected,
        "correct_option": question.correct_option,
        "is_correct": is_correct,
        "awarded_marks": 1 if is_correct else 0,
        "max_marks": 1,
        "explanation": question.ai_explanation or "",
    }
