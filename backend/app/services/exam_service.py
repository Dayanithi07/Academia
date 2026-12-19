from datetime import datetime, timezone
from uuid import UUID, uuid4
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.exam import Exam, ExamAttempt
from app.repositories.exam_repo import ExamRepository
from app.repositories.paper_repo import PaperRepository
from app.schemas.exam import (
    AutoAssembleRequest,
    ExamCreate,
    ExamStartResponse,
    ExamSubmitRequest,
    LiveExamQuestionOut,
)
from app.services.exam_timer import (
    acquire_submit_lock,
    delete_autosave_state,
    get_autosave_state,
    get_exam_deadline,
    set_exam_deadline,
)


class ExamService:
    def __init__(self, db: AsyncSession) -> None:
        self.exams = ExamRepository(db)
        self.papers = PaperRepository(db)

    async def auto_assemble(self, body: AutoAssembleRequest) -> dict:
        approved = await self.papers.list_approved_questions(
            class_level=body.class_level, subject=body.subject
        )
        selected = []
        running_marks = 0
        for q in approved:
            if running_marks + q.marks <= body.total_marks:
                selected.append(
                    {
                        "id": str(q.id),
                        "chapter": q.chapter,
                        "marks": q.marks,
                        "difficulty": q.difficulty,
                        "stem": q.stem,
                    }
                )
                running_marks += q.marks
        return {
            "subject": body.subject,
            "target_marks": body.total_marks,
            "assembled_marks": running_marks,
            "questions": selected,
        }

    async def create_exam(self, school_id: UUID, body: ExamCreate) -> Exam:
        exam = Exam(
            title=body.title,
            school_id=school_id,
            class_level=body.class_level,
            subject=body.subject,
            duration_minutes=body.duration_minutes,
            total_marks=body.total_marks,
            status="Live" if body.publish else "Scheduled",
        )
        return await self.exams.create_exam(exam)

    async def start_exam(
        self, exam_id: UUID, student_id: UUID, student_name: str, school_id: UUID
    ) -> ExamStartResponse:
        exam = await self.exams.get_exam(exam_id)
        if not exam:
            raise HTTPException(status_code=404, detail="Examination not found")
        attempt = ExamAttempt(
            exam_id=exam.id,
            student_id=student_id,
            student_name=student_name,
            started_at=datetime.now(timezone.utc),
            max_score=float(exam.total_marks),
            status="In Progress",
            idempotency_key=f"start-{exam.id}-{student_id}-{uuid4()}",
            school_id=school_id,
        )
        created = await self.exams.create_attempt(attempt)
        deadline = await set_exam_deadline(str(created.id), exam.duration_minutes)

        approved = await self.papers.list_approved_questions(
            class_level=exam.class_level, subject=exam.subject
        )
        live_questions = [
            LiveExamQuestionOut(
                id=q.id,
                stem=q.stem,
                marks=q.marks,
                options=q.options,
            )
            for q in approved
        ]
        return ExamStartResponse(
            attempt_id=created.id,
            exam_id=exam.id,
            server_deadline=deadline,
            questions=live_questions,
        )

    async def submit_exam(self, body: ExamSubmitRequest) -> ExamAttempt:
        existing = await self.exams.get_attempt_by_idempotency(body.idempotency_key)
        if existing:
            return existing

        locked = await acquire_submit_lock(body.idempotency_key)
        if not locked:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Submission already in progress",
            )

        attempt = await self.exams.get_attempt(body.attempt_id)
        if not attempt:
            raise HTTPException(status_code=404, detail="Attempt not found")
        if attempt.status != "In Progress":
            return attempt

        deadline = await get_exam_deadline(str(attempt.id))
        now = datetime.now(timezone.utc)
        if deadline and now > deadline:
            attempt.submitted_at = deadline
        else:
            attempt.submitted_at = now

        autosave = await get_autosave_state(str(attempt.id))
        autosave_answers = autosave.get("answers", {}) if isinstance(autosave, dict) else {}
        answers = {**autosave_answers, **body.answers}
        await delete_autosave_state(str(attempt.id))

        score = 0.0
        exam = await self.exams.get_exam(attempt.exam_id)
        if exam:
            questions = await self.papers.list_approved_questions(
                class_level=exam.class_level, subject=exam.subject
            )
            by_id = {str(q.id): q for q in questions}
            for qid, answer in answers.items():
                question = by_id.get(qid)
                if question is None or question.correct_option is None:
                    continue
                if str(answer).strip() == str(question.correct_option):
                    score += float(question.marks)
        attempt.score = min(score, attempt.max_score)
        attempt.status = "Submitted"
        attempt.idempotency_key = body.idempotency_key
        return await self.exams.save_attempt(attempt)

    async def grade_subjective(
        self, attempt_id: UUID, score: float
    ) -> ExamAttempt:
        attempt = await self.exams.get_attempt(attempt_id)
        if not attempt:
            raise HTTPException(status_code=404, detail="Attempt not found")
        attempt.score = min(score, attempt.max_score)
        attempt.status = "Evaluated"
        return await self.exams.save_attempt(attempt)
