from uuid import UUID
from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.exam_repo import ExamRepository
from app.schemas.exam import (
    AutoAssembleRequest,
    ExamAttemptOut,
    ExamCreate,
    ExamOut,
    SubjectiveGradeRequest,
)
from app.services.exam_service import ExamService

router = APIRouter(
    prefix="/teacher/exams",
    tags=["Teacher Examinations"],
    dependencies=[Depends(require_roles("Teacher", "HOD"))],
)


@router.post("/auto-assemble")
async def auto_assemble_exam(
    body: AutoAssembleRequest, db: AsyncSession = Depends(get_tenant_db)
):
    return await ExamService(db).auto_assemble(body)


@router.post("", response_model=ExamOut)
async def create_or_publish_exam(
    body: ExamCreate,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).create_exam(UUID(current_user.school_id), body)


@router.get("/{exam_id}/scripts", response_model=list[ExamAttemptOut])
async def list_exam_scripts(exam_id: UUID, db: AsyncSession = Depends(get_tenant_db)):
    return await ExamRepository(db).list_attempts_for_exam(exam_id)


@router.patch("/{exam_id}/scripts/{attempt_id}/grade", response_model=ExamAttemptOut)
async def grade_subjective_script(
    exam_id: UUID,
    attempt_id: UUID,
    body: SubjectiveGradeRequest,
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).grade_subjective(attempt_id, body.score)
