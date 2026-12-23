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

    async def auto_assemble(self, body: AutoAssembleRequest, school_id: UUID) -> dict:
        approved = await self.papers.list_approved_questions(
            class_level=body.class_level, subject=body.subject, school_id=school_id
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
        total_marks = body.total_marks
        if body.publish:
            approved = await self.papers.list_approved_questions(
                class_level=body.class_level, subject=body.subject, school_id=school_id
            )
            if body.question_ids:
                wanted = set(body.question_ids)
                approved = [q for q in approved if q.id in wanted]
                if len(approved) != len(wanted):
                    raise HTTPException(status_code=409, detail="Some picked questions are not approved for this class and subject")
            if not approved:
                raise HTTPException(status_code=409, detail="No approved questions for this class and subject")
            total_marks = sum(q.marks for q in approved)
        exam = Exam(
            title=body.title,
            school_id=school_id,
            class_level=body.class_level,
            subject=body.subject,
            duration_minutes=body.duration_minutes,
            total_marks=total_marks,
            question_ids=[str(i) for i in body.question_ids] if body.question_ids else None,
            status="Live" if body.publish else "Scheduled",
        )
        return await self.exams.create_exam(exam)

    async def start_exam(
        self, exam_id: UUID, student_id: UUID, student_name: str, school_id: UUID
    ) -> ExamStartResponse:
        exam = await self.exams.get_exam(exam_id)
        if not exam or exam.school_id != school_id:
            raise HTTPException(status_code=404, detail="Examination not found")
        if exam.status != "Live":
            raise HTTPException(status_code=409, detail="Examination is not live")

        approved = await self.questions_for(exam)
        if not approved:
            raise HTTPException(status_code=409, detail="Examination has no questions yet")
        live_questions = [
            LiveExamQuestionOut(id=q.id, stem=q.stem, marks=q.marks, options=q.options)
            for q in approved
        ]

        # One attempt per student: resume it if still open.
        for previous in await self.exams.list_student_attempts(
            student_id, school_id=school_id
        ):
            if previous.exam_id != exam.id:
                continue
            if previous.status != "In Progress":
                raise HTTPException(status_code=409, detail="You have already submitted this examination")
            saved = await get_autosave_state(str(previous.id)) or {}
            deadline = await get_exam_deadline(str(previous.id))
            return ExamStartResponse(
                attempt_id=previous.id,
                exam_id=exam.id,
                server_deadline=deadline or datetime.now(timezone.utc),
                questions=live_questions,
                saved_answers=saved.get("answers", {}),
                saved_marked_ids=saved.get("marked_ids", []),
            )

        attempt = ExamAttempt(
            exam_id=exam.id,
            student_id=student_id,
            student_name=student_name,
            started_at=datetime.now(timezone.utc),
            max_score=float(sum(q.marks for q in approved)),
            status="In Progress",
            idempotency_key=f"start-{exam.id}-{student_id}-{uuid4()}",
            school_id=school_id,
        )
        created = await self.exams.create_attempt(attempt)
        deadline = await set_exam_deadline(str(created.id), exam.duration_minutes)
        return ExamStartResponse(
            attempt_id=created.id,
            exam_id=exam.id,
            server_deadline=deadline,
            questions=live_questions,
        )

    async def questions_for(self, exam: Exam) -> list:
        """The picked questions, or every approved one for exams without a selection."""
        approved = await self.papers.list_approved_questions(
            class_level=exam.class_level,
            subject=exam.subject,
            school_id=exam.school_id,
        )
        if exam.question_ids:
            by_id = {str(q.id): q for q in approved}
            return [by_id[i] for i in exam.question_ids if i in by_id]
        return approved

    async def require_own_attempt(
        self,
        attempt_id: UUID,
        student_id: UUID,
        exam_id: UUID | None = None,
        school_id: UUID | None = None,
    ) -> ExamAttempt:
        attempt = await self.exams.get_attempt(attempt_id)
        if not attempt or attempt.student_id != student_id:
            raise HTTPException(status_code=404, detail="Attempt not found")
        if school_id is not None and attempt.school_id != school_id:
            raise HTTPException(status_code=404, detail="Attempt not found")
        if exam_id is not None and attempt.exam_id != exam_id:
            raise HTTPException(status_code=404, detail="Attempt not found for this examination")
        return attempt

    async def require_school_exam(self, exam_id: UUID, school_id: UUID) -> Exam:
        exam = await self.exams.get_exam(exam_id)
        if not exam or exam.school_id != school_id:
            raise HTTPException(status_code=404, detail="Examination not found")
        return exam

    async def submit_exam(
        self,
        body: ExamSubmitRequest,
        student_id: UUID,
        exam_id: UUID | None = None,
        school_id: UUID | None = None,
    ) -> ExamAttempt:
        if exam_id is not None and school_id is not None:
            await self.require_school_exam(exam_id, school_id)
        await self.require_own_attempt(
            body.attempt_id, student_id, exam_id, school_id=school_id
        )
        existing = await self.exams.get_attempt_by_idempotency(body.idempotency_key)
        if existing and existing.id == body.attempt_id:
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
        if school_id is not None and (not exam or exam.school_id != school_id):
            raise HTTPException(status_code=404, detail="Examination not found")
        if exam:
            questions = await self.questions_for(exam)
            by_id = {str(q.id): q for q in questions}
            for qid, answer in answers.items():
                question = by_id.get(qid)
                if question is None or question.correct_option is None:
                    continue
                if str(answer).strip() == str(question.correct_option):
                    score += float(question.marks)
        attempt.answers = answers
        attempt.score = min(score, attempt.max_score)
        attempt.status = "Submitted"
        attempt.idempotency_key = body.idempotency_key
        return await self.exams.save_attempt(attempt)

    async def grade_subjective(
        self, exam_id: UUID, attempt_id: UUID, school_id: UUID, score: float
    ) -> ExamAttempt:
        await self.require_school_exam(exam_id, school_id)
        attempt = await self.exams.get_attempt(attempt_id)
        if not attempt or attempt.exam_id != exam_id or attempt.school_id != school_id:
            raise HTTPException(status_code=404, detail="Attempt not found for this examination")
        if attempt.status == "In Progress":
            raise HTTPException(status_code=409, detail="The student has not submitted this attempt yet")
        if score < 0 or score > attempt.max_score:
            raise HTTPException(
                status_code=422, detail=f"Score must be between 0 and {attempt.max_score:g}"
            )
        attempt.score = score
        attempt.status = "Evaluated"
        return await self.exams.save_attempt(attempt)
