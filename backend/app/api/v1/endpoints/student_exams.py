from uuid import UUID
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.exam_repo import ExamRepository
from app.schemas.exam import (
    AutosaveRequest,
    ExamAttemptOut,
    ExamOut,
    ExamStartResponse,
    ExamSubmitRequest,
)
from app.services.exam_service import ExamService
from app.services.exam_timer import save_autosave_state

router = APIRouter(
    prefix="/student",
    tags=["Student Examinations"],
    dependencies=[Depends(require_roles("Student"))],
)


@router.get("/exams", response_model=list[ExamOut])
async def list_assigned_exams(db: AsyncSession = Depends(get_tenant_db)):
    return await ExamRepository(db).list_exams()


@router.post("/exams/{exam_id}/start", response_model=ExamStartResponse)
async def start_exam(
    exam_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).start_exam(
        exam_id=exam_id,
        student_id=UUID(current_user.user_id),
        student_name="Student",
        school_id=UUID(current_user.school_id),
    )


@router.put("/exams/{exam_id}/autosave")
async def autosave_exam(exam_id: UUID, body: AutosaveRequest) -> dict[str, str]:
    await save_autosave_state(str(body.attempt_id), body.answers, body.marked_ids)
    return {"status": "autosaved", "exam_id": str(exam_id)}


@router.post("/exams/{exam_id}/submit", response_model=ExamAttemptOut)
async def submit_exam(
    exam_id: UUID,
    body: ExamSubmitRequest,
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).submit_exam(body)


@router.get("/results", response_model=list[ExamAttemptOut])
async def list_student_results(
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamRepository(db).list_student_attempts(UUID(current_user.user_id))
