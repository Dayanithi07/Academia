from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.exam import AttemptEvent, Exam, ExamAttempt
from app.repositories.exam_repo import ExamRepository
from app.repositories.paper_repo import PaperRepository
from app.schemas.exam import (
    COUNTED_EVENT_KINDS,
    AttemptEventsRequest,
    AttemptEventsResponse,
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


# Students may still send their final answers this long after the deadline (network lag).
SUBMIT_GRACE = timedelta(seconds=30)
# One attempt cannot store more integrity events than this (a noisy client cannot fill the table).
MAX_EVENTS_PER_ATTEMPT = 200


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

    @staticmethod
    def _validate_window(body: ExamCreate) -> tuple[datetime | None, datetime | None]:
        now = datetime.now(timezone.utc)
        opens_at, closes_at = body.opens_at, body.closes_at
        if opens_at is None and closes_at is None:
            return None, None
        if body.publish and closes_at is None:
            raise HTTPException(status_code=422, detail="Set when the examination closes")
        if body.publish and opens_at is None:
            opens_at = now
        if closes_at is not None:
            if opens_at is not None and closes_at <= opens_at:
                raise HTTPException(status_code=422, detail="Closing time must be after the opening time")
            if body.publish and closes_at <= now:
                raise HTTPException(status_code=422, detail="Closing time must be in the future")
            if opens_at is not None and closes_at - opens_at < timedelta(minutes=body.duration_minutes):
                raise HTTPException(
                    status_code=422,
                    detail="The open window is shorter than the examination duration",
                )
        return opens_at, closes_at

    @staticmethod
    def effective_marks(exam: Exam | None, question) -> int:
        overrides = getattr(exam, "question_marks", None) if exam else None
        if isinstance(overrides, dict):
            raw = overrides.get(str(question.id))
            if raw is not None:
                return int(raw)
        return int(question.marks)

    async def create_exam(self, school_id: UUID, body: ExamCreate) -> Exam:
        total_marks = body.total_marks
        opens_at, closes_at = self._validate_window(body)
        cleaned_marks: dict[str, int] | None = None
        if body.question_marks:
            cleaned_marks = {}
            for qid, m in body.question_marks.items():
                if m < 1 or m > 50:
                    raise HTTPException(
                        status_code=422,
                        detail="Question marks must be between 1 and 50",
                    )
                cleaned_marks[str(qid)] = int(m)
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
            total_marks = sum(
                cleaned_marks.get(str(q.id), q.marks) if cleaned_marks else q.marks
                for q in approved
            )
        exam = Exam(
            title=body.title,
            school_id=school_id,
            class_level=body.class_level,
            subject=body.subject,
            duration_minutes=body.duration_minutes,
            total_marks=total_marks,
            question_ids=[str(i) for i in body.question_ids] if body.question_ids else None,
            question_marks=cleaned_marks,
            status="Live" if body.publish else "Scheduled",
            opens_at=opens_at,
            closes_at=closes_at,
            violation_policy=body.violation_policy,
            max_violations=body.max_violations,
        )
        return await self.exams.create_exam(exam)

    async def start_exam(
        self, exam_id: UUID, student_id: UUID, student_name: str, school_id: UUID
    ) -> ExamStartResponse:
        exam = await self.exams.get_exam(exam_id)
        if not exam or exam.school_id != school_id:
            raise HTTPException(status_code=404, detail="Examination not found")
        now = datetime.now(timezone.utc)
        if exam.status != "Live":
            raise HTTPException(status_code=409, detail="Examination is not live")
        if exam.opens_at is not None and now < exam.opens_at:
            raise HTTPException(status_code=409, detail="Examination has not opened yet")
        if exam.closes_at is not None and now >= exam.closes_at:
            raise HTTPException(status_code=409, detail="Examination is closed")

        approved = await self.questions_for(exam)
        if not approved:
            raise HTTPException(status_code=409, detail="Examination has no questions yet")
        live_questions = [
            LiveExamQuestionOut(
                id=q.id,
                stem=q.stem,
                marks=self.effective_marks(exam, q),
                options=q.options,
            )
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
            deadline = previous.deadline_at or await get_exam_deadline(str(previous.id))
            if deadline is not None and now >= deadline:
                await self.finalize_attempt(previous, exam, "timeout")
                raise HTTPException(status_code=409, detail="Your time for this examination is over")
            saved = await get_autosave_state(str(previous.id)) or {}
            return ExamStartResponse(
                attempt_id=previous.id,
                exam_id=exam.id,
                server_deadline=deadline or now,
                questions=live_questions,
                saved_answers=saved.get("answers", {}),
                saved_marked_ids=saved.get("marked_ids", []),
                violation_policy=exam.violation_policy,
                max_violations=exam.max_violations,
                violation_count=previous.violation_count,
            )

        deadline = now + timedelta(minutes=exam.duration_minutes)
        if exam.closes_at is not None:
            deadline = min(deadline, exam.closes_at)
        attempt = ExamAttempt(
            exam_id=exam.id,
            student_id=student_id,
            student_name=student_name,
            started_at=now,
            deadline_at=deadline,
            max_score=float(sum(self.effective_marks(exam, q) for q in approved)),
            status="In Progress",
            idempotency_key=f"start-{exam.id}-{student_id}-{uuid4()}",
            school_id=school_id,
        )
        created = await self.exams.create_attempt(attempt)
        await set_exam_deadline(str(created.id), deadline)
        return ExamStartResponse(
            attempt_id=created.id,
            exam_id=exam.id,
            server_deadline=deadline,
            questions=live_questions,
            violation_policy=exam.violation_policy,
            max_violations=exam.max_violations,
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

        exam = await self.exams.get_exam(attempt.exam_id)
        if school_id is not None and (not exam or exam.school_id != school_id):
            raise HTTPException(status_code=404, detail="Examination not found")
        deadline = attempt.deadline_at or await get_exam_deadline(str(attempt.id))
        late = deadline is not None and datetime.now(timezone.utc) > deadline + SUBMIT_GRACE
        # After the grace period only what was autosaved before the deadline counts.
        return await self.finalize_attempt(
            attempt,
            exam,
            "timeout" if late else "student",
            body.answers if not late else {},
            idempotency_key=body.idempotency_key,
        )

    async def finalize_attempt(
        self,
        attempt: ExamAttempt,
        exam: Exam | None,
        reason: str,
        final_answers: dict[str, str] | None = None,
        idempotency_key: str | None = None,
    ) -> ExamAttempt:
        """Close an open attempt: merge the autosave, score it and stamp how it ended."""
        if attempt.status != "In Progress":
            return attempt
        now = datetime.now(timezone.utc)
        deadline = attempt.deadline_at
        attempt.submitted_at = min(now, deadline) if deadline else now
        autosave = await get_autosave_state(str(attempt.id))
        autosave_answers = autosave.get("answers", {}) if isinstance(autosave, dict) else {}
        answers = {**autosave_answers, **(final_answers or {})}
        await delete_autosave_state(str(attempt.id))

        attempt.answers = answers
        # Formal examinations are evaluated in the teacher correction panel (only practice tests auto-score 1-mark MCQs).
        attempt.score = None
        attempt.status = "Submitted"
        attempt.submit_reason = reason
        if idempotency_key:
            attempt.idempotency_key = idempotency_key
        return await self.exams.save_attempt(attempt)

    async def close_expired_attempts(
        self, school_id: UUID | None = None, exam_id: UUID | None = None, limit: int = 200
    ) -> int:
        """Finalise every open attempt whose deadline has passed, so scripts are ready at once."""
        expired = await self.exams.list_expired_attempts(
            datetime.now(timezone.utc), school_id=school_id, exam_id=exam_id, limit=limit
        )
        exams: dict[UUID, Exam | None] = {}
        for attempt in expired:
            if attempt.exam_id not in exams:
                exams[attempt.exam_id] = await self.exams.get_exam(attempt.exam_id)
            await self.finalize_attempt(attempt, exams[attempt.exam_id], "timeout")
        return len(expired)

    async def record_events(
        self, body: AttemptEventsRequest, student_id: UUID, exam_id: UUID, school_id: UUID
    ) -> AttemptEventsResponse:
        exam = await self.require_school_exam(exam_id, school_id)
        attempt = await self.require_own_attempt(
            body.attempt_id, student_id, exam_id, school_id=school_id
        )
        if attempt.status != "In Progress":
            raise HTTPException(status_code=409, detail="Attempt already submitted")
        stored = await self.exams.count_events(attempt.id)
        room = max(0, MAX_EVENTS_PER_ATTEMPT - stored)
        accepted = body.events[:room]
        counted = sum(1 for e in accepted if e.kind in COUNTED_EVENT_KINDS)
        await self.exams.add_events(
            [
                AttemptEvent(
                    school_id=school_id,
                    exam_id=exam_id,
                    attempt_id=attempt.id,
                    student_id=student_id,
                    kind=e.kind,
                    duration_ms=e.duration_ms,
                )
                for e in accepted
            ],
            attempt,
            counted,
        )
        auto = False
        if exam.violation_policy == "auto_submit" and attempt.violation_count >= exam.max_violations:
            await self.finalize_attempt(attempt, exam, "violations")
            auto = True
        return AttemptEventsResponse(
            violation_count=attempt.violation_count,
            max_violations=exam.max_violations,
            violation_policy=exam.violation_policy,
            auto_submitted=auto,
        )

    async def grade_subjective(
        self,
        exam_id: UUID,
        attempt_id: UUID,
        school_id: UUID,
        score: float | None = None,
        remarks: str | None = None,
        question_scores: dict[str, float] | None = None,
        question_remarks: dict[str, str] | None = None,
    ) -> ExamAttempt:
        exam = await self.require_school_exam(exam_id, school_id)
        attempt = await self.exams.get_attempt(attempt_id)
        if not attempt or attempt.exam_id != exam_id or attempt.school_id != school_id:
            raise HTTPException(status_code=404, detail="Attempt not found for this examination")
        if attempt.status == "In Progress":
            raise HTTPException(status_code=409, detail="The student has not submitted this attempt yet")
        if exam.closes_at is not None and datetime.now(timezone.utc) < exam.closes_at:
            raise HTTPException(status_code=409, detail="Scripts open when the examination closes")

        if question_scores is not None:
            questions = await self.questions_for(exam)
            by_id = {str(q.id): q for q in questions}
            cleaned_marks: dict[str, float] = {}
            for qid, val in question_scores.items():
                q = by_id.get(qid)
                if q is None:
                    raise HTTPException(status_code=422, detail=f"Question {qid} does not belong to this examination")
                max_q = self.effective_marks(exam, q)
                if val < 0 or val > max_q:
                    raise HTTPException(
                        status_code=422,
                        detail=f"Marks for question must be between 0 and {max_q:g}",
                    )
                cleaned_marks[qid] = float(val)
            cleaned_remarks = {
                qid: str(r).strip()[:500]
                for qid, r in (question_remarks or {}).items()
                if qid in by_id and str(r).strip()
            }
            attempt.question_scores = {"marks": cleaned_marks, "remarks": cleaned_remarks}
            if score is None:
                score = sum(cleaned_marks.values())

        if score is None:
            raise HTTPException(status_code=422, detail="Provide a total score or per-question marks")
        if score < 0 or score > attempt.max_score:
            raise HTTPException(
                status_code=422, detail=f"Score must be between 0 and {attempt.max_score:g}"
            )
        if remarks is not None:
            attempt.remarks = remarks.strip() or None
        attempt.score = float(score)
        attempt.status = "Evaluated"
        if attempt.appeal_status == "Appealed":
            attempt.appeal_status = "Resolved"
        saved = await self.exams.save_attempt(attempt)
        if attempt.appeal_status == "Resolved":
            from app.repositories.notification_repo import NotificationRepository

            await NotificationRepository(self.exams.db).emit(
                school_id=school_id,
                target_user_id=attempt.student_id,
                title="Re-evaluation Completed",
                detail=f"{exam.title} has been reviewed by your teacher. Please review and confirm your marks.",
                path=f"/student/results?attemptId={attempt.id}",
            )
        return saved

    async def confirm_result(
        self, attempt_id: UUID, student_id: UUID, school_id: UUID
    ) -> ExamAttempt:
        attempt = await self.require_own_attempt(attempt_id, student_id, school_id=school_id)
        if attempt.status != "Evaluated":
            raise HTTPException(
                status_code=409,
                detail="Marks can only be confirmed after teacher evaluation",
            )
        attempt.student_confirmed = True
        attempt.student_confirmed_at = datetime.now(timezone.utc)
        attempt.appeal_status = "Confirmed"
        return await self.exams.save_attempt(attempt)

    async def appeal_result(
        self,
        attempt_id: UUID,
        student_id: UUID,
        school_id: UUID,
        question_ids: list[str],
        reason: str,
    ) -> ExamAttempt:
        attempt = await self.require_own_attempt(attempt_id, student_id, school_id=school_id)
        if attempt.status != "Evaluated":
            raise HTTPException(
                status_code=409,
                detail="Re-evaluation can only be requested after teacher evaluation",
            )
        if attempt.student_confirmed:
            raise HTTPException(
                status_code=409,
                detail="Confirmed results cannot be appealed",
            )
        attempt.appeal_status = "Appealed"
        attempt.appeal_question_ids = [str(qid) for qid in question_ids]
        attempt.appeal_reason = reason.strip()
        attempt.appealed_at = datetime.now(timezone.utc)
        saved = await self.exams.save_attempt(attempt)

        from app.repositories.notification_repo import NotificationRepository

        exam = await self.exams.get_exam(attempt.exam_id, school_id=school_id)
        exam_title = exam.title if exam else "Examination"
        scope = (
            f"{len(question_ids)} specific question(s)"
            if question_ids
            else "general review"
        )
        await NotificationRepository(self.exams.db).emit(
            school_id=school_id,
            target_role="Teacher",
            title="Result Appeal Requested",
            detail=f"{attempt.student_name} requested {scope} on {exam_title}.",
            path=f"/teacher/exams/{attempt.exam_id}/evaluate/{attempt.id}",
        )
        return saved
