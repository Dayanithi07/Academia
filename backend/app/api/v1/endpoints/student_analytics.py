from uuid import UUID
from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy as cp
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
    request: Request,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    async def load():
        attempts = await ExamRepository(db).list_student_attempts(
            UUID(current_user.user_id), school_id=UUID(current_user.school_id)
        )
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
