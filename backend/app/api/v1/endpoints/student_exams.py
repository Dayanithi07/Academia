from datetime import datetime, timezone
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy as cp
from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.exam_repo import ExamRepository
from app.repositories.user_repo import UserRepository
from app.schemas.exam import (
    AppealRequest,
    AttemptEventsRequest,
    AttemptEventsResponse,
    AutosaveRequest,
    ExamAttemptOut,
    ExamOut,
    ExamStartResponse,
    ExamSubmitRequest,
)
from app.services.audit_service import AuditService, resolve_actor_name
from app.services.exam_service import ExamService
from app.services.exam_timer import save_autosave_state

router = APIRouter(
    prefix="/student",
    tags=["Student Examinations"],
    dependencies=[Depends(require_roles("Student"))],
)


@router.get("/exams", response_model=list[ExamOut])
async def list_assigned_exams(
    request: Request,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    student = await UserRepository(db).get_by_id(UUID(current_user.user_id))

    async def load():
        exams = await ExamRepository(db).list_exams(UUID(current_user.school_id))
        if student is None:
            return exams
        return [e for e in exams if ExamService.is_student_eligible(student, e)]

    params = {
        "class_level": getattr(student, "class_level", None),
        "section": getattr(student, "section", None),
    }
    return await cp.serve(
        request, current_user.school_id, cp.EXAMS, load, params=params, response_type=list[ExamOut]
    )


@router.post("/exams/{exam_id}/start", response_model=ExamStartResponse)
async def start_exam(
    exam_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    user = await UserRepository(db).get_by_id(UUID(current_user.user_id))
    if not user or str(user.school_id) != current_user.school_id:
        raise HTTPException(status_code=404, detail="User not found")
    return await ExamService(db).start_exam(
        exam_id=exam_id,
        student_id=UUID(current_user.user_id),
        student_name=user.name,
        school_id=UUID(current_user.school_id),
        student=user,
    )


@router.put("/exams/{exam_id}/autosave")
async def autosave_exam(
    exam_id: UUID,
    body: AutosaveRequest,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
) -> dict[str, str]:
    school_id = UUID(current_user.school_id)
    service = ExamService(db)
    await service.require_school_exam(exam_id, school_id)
    attempt = await service.require_own_attempt(
        body.attempt_id, UUID(current_user.user_id), exam_id, school_id=school_id
    )
    if attempt.status != "In Progress":
        raise HTTPException(status_code=409, detail="Attempt already submitted")
    if attempt.deadline_at is not None and datetime.now(timezone.utc) > attempt.deadline_at:
        raise HTTPException(status_code=409, detail="Time is up")
    await save_autosave_state(str(body.attempt_id), body.answers, body.marked_ids)
    return {"status": "autosaved", "exam_id": str(exam_id)}


@router.post("/exams/{exam_id}/events", response_model=AttemptEventsResponse)
async def report_attempt_events(
    exam_id: UUID,
    body: AttemptEventsRequest,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Tab switches, fullscreen exits and similar. Timestamps are taken on the server."""
    return await ExamService(db).record_events(
        body, UUID(current_user.user_id), exam_id, UUID(current_user.school_id)
    )


@router.post("/exams/{exam_id}/submit", response_model=ExamAttemptOut)
async def submit_exam(
    exam_id: UUID,
    body: ExamSubmitRequest,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    attempt = await ExamService(db).submit_exam(
        body,
        UUID(current_user.user_id),
        exam_id,
        school_id=UUID(current_user.school_id),
    )
    actor = await resolve_actor_name(db, current_user.user_id)
    await AuditService(db).record(
        actor=actor,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="student.submit_exam",
        target_resource=str(exam_id),
    )
    return attempt


@router.get("/results", response_model=list[ExamAttemptOut])
async def list_student_results(
    request: Request,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    async def load():
        return await ExamRepository(db).list_student_attempts(
            UUID(current_user.user_id), school_id=UUID(current_user.school_id)
        )

    return await cp.serve(
        request, cp.user_scope(current_user.user_id), cp.STUDENT, load,
        response_type=list[ExamAttemptOut], params={"v": "results"},
    )


@router.get("/results/{attempt_id}/review")
async def review_attempt(
    attempt_id: UUID,
    request: Request,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Per-question marking, available only after the student has submitted."""

    async def load() -> list[dict]:
        school_id = UUID(current_user.school_id)
        service = ExamService(db)
        attempt = await service.require_own_attempt(
            attempt_id, UUID(current_user.user_id), school_id=school_id
        )
        if attempt.status == "In Progress":
            raise HTTPException(status_code=409, detail="Submit the examination first")
        exam = await service.require_school_exam(attempt.exam_id, school_id)
        questions = await service.questions_for(exam)
        answers = attempt.answers or {}
        saved_marks = (
            attempt.question_scores.get("marks", {})
            if isinstance(attempt.question_scores, dict)
            else {}
        )
        saved_remarks = (
            attempt.question_scores.get("remarks", {})
            if isinstance(attempt.question_scores, dict)
            else {}
        )
        is_evaluated = attempt.status == "Evaluated"
        review = []
        for q in questions:
            qid = str(q.id)
            given = answers.get(qid)
            q_marks = ExamService.effective_marks(exam, q)
            if is_evaluated:
                if qid in saved_marks:
                    awarded = float(saved_marks[qid])
                    correct = awarded >= float(q_marks)
                else:
                    correct = q.correct_option is not None and str(given).strip() == str(q.correct_option)
                    awarded = q_marks if correct else 0
            else:
                correct = False
                awarded = 0
            review.append({
                "question_id": qid,
                "stem": q.stem,
                "kind": "mcq" if q.options else ("detailed" if q_marks >= 4 else "short"),
                "attempted": given is not None and str(given).strip() != "",
                "chapter": q.chapter,
                "topic": q.topic,
                "marks": q_marks,
                "awarded": awarded,
                "correct": correct,
                "teacher_remark": saved_remarks.get(qid, "") if is_evaluated else "",
                "explanation": (q.ai_explanation or "") if is_evaluated else "",
            })
        return review

    # Only a finished attempt is ever stored (the loader raises 409 otherwise), and a teacher's
    # re-grade clears the student scope.
    return await cp.serve(
        request, cp.user_scope(current_user.user_id), cp.STUDENT, load,
        params={"v": "review", "attempt": str(attempt_id)},
    )


@router.post("/results/{attempt_id}/confirm", response_model=ExamAttemptOut)
async def confirm_student_result(
    attempt_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).confirm_result(
        attempt_id, UUID(current_user.user_id), UUID(current_user.school_id)
    )


@router.post("/results/{attempt_id}/appeal", response_model=ExamAttemptOut)
async def appeal_student_result(
    attempt_id: UUID,
    body: AppealRequest,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).appeal_result(
        attempt_id,
        UUID(current_user.user_id),
        UUID(current_user.school_id),
        body.question_ids,
        body.reason,
    )
