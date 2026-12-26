from datetime import datetime, timedelta, timezone
from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy as cp
from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.exam_repo import ExamRepository
from app.schemas.exam import (
    AttemptEventOut,
    AutoAssembleRequest,
    ExamAttemptOut,
    ExamCreate,
    ExamOut,
    SubjectiveGradeRequest,
)
from app.services.audit_service import AuditService, resolve_actor_name
from app.services.exam_service import ExamService

SCRIPTS_LOCKED = "Scripts open when the examination closes"


def _require_closed(exam) -> None:
    """Scripts and integrity data stay sealed until the exam's closing time has passed."""
    if exam.closes_at is not None and datetime.now(timezone.utc) < exam.closes_at:
        raise HTTPException(status_code=409, detail=SCRIPTS_LOCKED)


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


@router.get("/used-questions", response_model=list[str])
async def list_used_questions(
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamRepository(db).list_used_question_ids(UUID(current_user.school_id))


@router.get("/{exam_id}/scripts", response_model=list[ExamAttemptOut])
async def list_exam_scripts(
    exam_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)
    service = ExamService(db)
    _require_closed(await service.require_school_exam(exam_id, school_id))
    # Scripts are ready the moment the deadline passes: close anything still open first.
    await service.close_expired_attempts(school_id=school_id, exam_id=exam_id)
    return await ExamRepository(db).list_attempts_for_exam(exam_id, school_id=school_id)


@router.get("/{exam_id}/scripts/{attempt_id}")
async def get_exam_script_detail(
    exam_id: UUID,
    attempt_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Per-question answers and auto-marking for one submitted student script."""
    school_id = UUID(current_user.school_id)
    service = ExamService(db)
    exam = await service.require_school_exam(exam_id, school_id)
    _require_closed(exam)
    attempt = await ExamRepository(db).get_attempt(attempt_id, school_id=school_id)
    if not attempt or attempt.exam_id != exam_id:
        raise HTTPException(status_code=404, detail="Attempt not found for this examination")
    if attempt.status == "In Progress":
        raise HTTPException(status_code=409, detail="Script answers are available after submission")

    questions = await service.questions_for(exam)
    answers = attempt.answers or {}
    saved_scores = attempt.question_scores or {}
    saved_marks = saved_scores.get("marks", {}) if isinstance(saved_scores, dict) else {}
    saved_remarks = saved_scores.get("remarks", {}) if isinstance(saved_scores, dict) else {}
    items = []
    for q in questions:
        qid = str(q.id)
        given = answers.get(qid)
        q_marks = ExamService.effective_marks(exam, q)
        is_mcq = bool(q.options)
        kind = "mcq" if is_mcq else ("detailed" if q_marks >= 4 else "short")
        auto_awarded = None
        if is_mcq and q.correct_option is not None:
            auto_awarded = float(q_marks) if str(given).strip() == str(q.correct_option) else 0.0
        awarded_marks = float(saved_marks[qid]) if qid in saved_marks else auto_awarded
        items.append(
            {
                "question_id": qid,
                "stem": q.stem,
                "kind": kind,
                "marks": q_marks,
                "chapter": q.chapter,
                "topic": q.topic,
                "options": q.options,
                "correct_option": q.correct_option,
                "student_answer": None if given is None else str(given),
                "auto_awarded": auto_awarded,
                "awarded_marks": awarded_marks,
                "question_remark": saved_remarks.get(qid, ""),
                "explanation": q.ai_explanation or "",
            }
        )
    return {
        "attempt_id": str(attempt.id),
        "student_name": attempt.student_name,
        "status": attempt.status,
        "score": attempt.score,
        "max_score": attempt.max_score,
        "submitted_at": attempt.submitted_at,
        "submit_reason": attempt.submit_reason,
        "violation_count": attempt.violation_count,
        "remarks": attempt.remarks or "",
        "student_confirmed": attempt.student_confirmed,
        "appeal_status": attempt.appeal_status,
        "appeal_question_ids": attempt.appeal_question_ids or [],
        "appeal_reason": attempt.appeal_reason or "",
        "questions": items,
    }


@router.get("/{exam_id}/integrity", response_model=dict[str, list[AttemptEventOut]])
async def list_exam_integrity(
    exam_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Integrity events grouped by attempt id."""
    school_id = UUID(current_user.school_id)
    _require_closed(await ExamService(db).require_school_exam(exam_id, school_id))
    grouped: dict[str, list[AttemptEventOut]] = {}
    for event in await ExamRepository(db).list_events_for_exam(exam_id, school_id):
        grouped.setdefault(str(event.attempt_id), []).append(AttemptEventOut.model_validate(event))
    return grouped


@router.patch("/{exam_id}/scripts/{attempt_id}/grade", response_model=ExamAttemptOut)
async def grade_subjective_script(
    exam_id: UUID,
    attempt_id: UUID,
    body: SubjectiveGradeRequest,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).grade_subjective(
        exam_id,
        attempt_id,
        UUID(current_user.school_id),
        score=body.score,
        remarks=body.remarks,
        question_scores=body.question_scores,
        question_remarks=body.question_remarks,
    )


@router.delete("/{exam_id}")
async def delete_exam(
    exam_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    deleted = await ExamRepository(db).delete_exam(exam_id, UUID(current_user.school_id))
    if not deleted:
        raise HTTPException(status_code=404, detail="Examination not found")
    actor = await resolve_actor_name(db, current_user.user_id)
    await AuditService(db).record(
        actor=actor,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="teacher.delete_exam",
        target_resource=deleted.title,
    )
    return {"deleted": True, "exam_id": str(exam_id)}


class ExtendTimeRequest(BaseModel):
    extra_minutes: int = Field(..., ge=1, le=60)


@router.get("/{exam_id}/roster")
async def list_live_roster(
    exam_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Live student participation status while exam is open (without exposing answers/scores)."""
    school_id = UUID(current_user.school_id)
    await ExamService(db).require_school_exam(exam_id, school_id)
    attempts = await ExamRepository(db).list_attempts_for_exam(exam_id, school_id=school_id)
    return [
        {
            "attempt_id": str(a.id),
            "student_id": str(a.student_id),
            "student_name": a.student_name,
            "status": a.status,
            "started_at": a.started_at,
            "deadline_at": a.deadline_at,
            "submitted_at": a.submitted_at,
            "violation_count": a.violation_count,
        }
        for a in attempts
    ]


@router.post("/{exam_id}/roster/{attempt_id}/extend")
async def extend_student_time(
    exam_id: UUID,
    attempt_id: UUID,
    body: ExtendTimeRequest,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Extend an active student's exam deadline by 1-60 minutes (EX-3)."""
    school_id = UUID(current_user.school_id)
    await ExamService(db).require_school_exam(exam_id, school_id)
    attempt = await ExamRepository(db).get_attempt(attempt_id, school_id=school_id)
    if not attempt or attempt.exam_id != exam_id:
        raise HTTPException(status_code=404, detail="Attempt not found for this examination")
    if attempt.status != "In Progress":
        raise HTTPException(status_code=409, detail="Can only extend time for an in-progress attempt")
    base_deadline = attempt.deadline_at or datetime.now(timezone.utc)
    attempt.deadline_at = base_deadline + timedelta(minutes=body.extra_minutes)
    await db.commit()
    await db.refresh(attempt)
    actor = await resolve_actor_name(db, current_user.user_id)
    await AuditService(db).record(
        actor=actor,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="teacher.extend_exam_time",
        target_resource=f"{attempt.student_name} (+{body.extra_minutes}m)",
    )
    return {"attempt_id": str(attempt.id), "deadline_at": attempt.deadline_at}
