from uuid import UUID
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.exam_repo import ExamRepository
from app.services.student_analytics import StudentAnalyticsService

router = APIRouter(
    prefix="/student",
    tags=["Student Analytics & Recommendations"],
    dependencies=[Depends(require_roles("Student"))],
)


@router.get("/performance")
async def get_student_performance(
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    attempts = await ExamRepository(db).list_student_attempts(UUID(current_user.user_id))
    scored = [a for a in attempts if a.score is not None and a.max_score > 0]
    overall = (
        round(sum((a.score or 0) / a.max_score for a in scored) / len(scored) * 100, 1)
        if scored
        else 0.0
    )
    return {
        "total_attempts": len(attempts),
        "overall_accuracy_percent": overall,
        "recent_attempts": attempts[:5],
    }


@router.get("/recommendations")
async def get_ai_recommendations(
    current_user: CurrentUser = Depends(require_roles("Student")),
    subject: str | None = None,
    db: AsyncSession = Depends(get_tenant_db),
):
    return await StudentAnalyticsService(db).recommendations(
        student_id=UUID(current_user.user_id), subject=subject
    )
