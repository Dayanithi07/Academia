from uuid import UUID
from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy as cp
from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.exam_repo import ExamRepository
from app.schemas.exam import (
    AutoAssembleRequest,
    ExamAttemptOut,
    ExamCreate,
    ExamOut,
    SubjectiveGradeRequest,
)
from app.services.audit_service import AuditService, resolve_actor_name
from app.services.exam_service import ExamService

router = APIRouter(
    prefix="/teacher/exams",
    tags=["Teacher Examinations"],
    dependencies=[Depends(require_roles("Teacher", "HOD"))],
)


@router.get("", response_model=list[ExamOut])
async def list_school_exams(
    request: Request,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    async def load():
        return await ExamRepository(db).list_exams(UUID(current_user.school_id))

    return await cp.serve(
        request, current_user.school_id, cp.EXAMS, load, response_type=list[ExamOut]
    )


@router.post("/auto-assemble")
async def auto_assemble_exam(
    body: AutoAssembleRequest,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).auto_assemble(body, UUID(current_user.school_id))


@router.post("", response_model=ExamOut)
async def create_or_publish_exam(
    body: ExamCreate,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    exam = await ExamService(db).create_exam(UUID(current_user.school_id), body)
    actor = await resolve_actor_name(db, current_user.user_id)
    await AuditService(db).record(
        actor=actor,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="teacher.publish_exam" if body.publish else "teacher.create_exam",
        target_resource=exam.title,
    )
    return exam


@router.get("/{exam_id}/scripts", response_model=list[ExamAttemptOut])
async def list_exam_scripts(
    exam_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)
    await ExamService(db).require_school_exam(exam_id, school_id)
    return await ExamRepository(db).list_attempts_for_exam(exam_id, school_id=school_id)


@router.patch("/{exam_id}/scripts/{attempt_id}/grade", response_model=ExamAttemptOut)
async def grade_subjective_script(
    exam_id: UUID,
    attempt_id: UUID,
    body: SubjectiveGradeRequest,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).grade_subjective(
        exam_id, attempt_id, UUID(current_user.school_id), body.score
    )
