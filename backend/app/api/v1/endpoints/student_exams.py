from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.exam_repo import ExamRepository
from app.repositories.paper_repo import PaperRepository
from app.repositories.user_repo import UserRepository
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
        student_name=(await UserRepository(db).get_by_id(UUID(current_user.user_id))).name,
        school_id=UUID(current_user.school_id),
    )


@router.put("/exams/{exam_id}/autosave")
async def autosave_exam(
    exam_id: UUID,
    body: AutosaveRequest,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
) -> dict[str, str]:
    attempt = await ExamService(db).require_own_attempt(body.attempt_id, UUID(current_user.user_id))
    if attempt.status != "In Progress":
        raise HTTPException(status_code=409, detail="Attempt already submitted")
    await save_autosave_state(str(body.attempt_id), body.answers, body.marked_ids)
    return {"status": "autosaved", "exam_id": str(exam_id)}


@router.post("/exams/{exam_id}/submit", response_model=ExamAttemptOut)
async def submit_exam(
    exam_id: UUID,
    body: ExamSubmitRequest,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamService(db).submit_exam(body, UUID(current_user.user_id))


@router.get("/results", response_model=list[ExamAttemptOut])
async def list_student_results(
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await ExamRepository(db).list_student_attempts(UUID(current_user.user_id))


@router.get("/results/{attempt_id}/review")
async def review_attempt(
    attempt_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Student")),
    db: AsyncSession = Depends(get_tenant_db),
) -> list[dict]:
    """Per-question marking, available only after the student has submitted."""
    attempt = await ExamService(db).require_own_attempt(attempt_id, UUID(current_user.user_id))
    if attempt.status == "In Progress":
        raise HTTPException(status_code=409, detail="Submit the examination first")
    exam = await ExamRepository(db).get_exam(attempt.exam_id)
    questions = await PaperRepository(db).list_approved_questions(
        class_level=exam.class_level, subject=exam.subject
    )
    answers = attempt.answers or {}
    review = []
    for q in questions:
        given = answers.get(str(q.id))
        correct = q.correct_option is not None and str(given).strip() == str(q.correct_option)
        review.append({
            "question_id": str(q.id),
            "chapter": q.chapter,
            "topic": q.topic,
            "marks": q.marks,
            "awarded": q.marks if correct else 0,
            "correct": correct,
            "explanation": q.ai_explanation or "",
        })
    return review
