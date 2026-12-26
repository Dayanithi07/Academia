from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from uuid import UUID, uuid4
from fastapi import HTTPException, status
from sqlalchemy.exc import IntegrityError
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

    @staticmethod
    def _chapter_targets(total_marks: int, weights: list[tuple[str, int]]) -> list[int]:
        """Marks per chapter: weight% of the total, remainders given to the largest fractions."""
        raw = [total_marks * w / 100 for _, w in weights]
        targets = [int(r) for r in raw]
        leftover = total_marks - sum(targets)
        order = sorted(range(len(raw)), key=lambda i: raw[i] - targets[i], reverse=True)
        for i in order[:leftover]:
            targets[i] += 1
        return targets

    @staticmethod
    def _pick_for_chapter(candidates: list, target: int) -> list:
        """Fill ``target`` marks, cycling Easy/Medium/Hard and alternating MCQ / written."""
        buckets: dict[str, list] = {"Easy": [], "Medium": [], "Hard": []}
        for q in sorted(candidates, key=lambda q: (bool(q.options), str(q.id))):
            buckets.setdefault(q.difficulty if q.difficulty in buckets else "Medium", []).append(q)
        ordered: list = []
        while any(buckets.values()):
            for level in ("Medium", "Easy", "Hard"):
                if buckets[level]:
                    # alternate the type within a level so MCQ and written questions mix
                    pool = buckets[level]
                    want_mcq = sum(1 for x in ordered if x.options) <= len(ordered) / 2
                    idx = next((i for i, x in enumerate(pool) if bool(x.options) == want_mcq), 0)
                    ordered.append(pool.pop(idx))
        picked, used = [], 0
        for q in ordered:
            if used + q.marks <= target:
                picked.append(q)
                used += q.marks
        return picked

    async def auto_assemble(self, body: AutoAssembleRequest, school_id: UUID) -> dict:
        weights = [(w.chapter.strip(), w.weight_percent) for w in body.weightages]
        if not weights:
            raise HTTPException(status_code=422, detail="Add at least one chapter weightage")
        keys = [c.lower() for c, _ in weights]
        if len(set(keys)) != len(keys):
            raise HTTPException(status_code=422, detail="Each chapter may appear only once")
        if sum(w for _, w in weights) != 100:
            raise HTTPException(status_code=422, detail="Chapter weightages must add up to 100%")

        approved = await self.papers.list_approved_questions(
            class_level=body.class_level, subject=body.subject, school_id=school_id
        )
        by_chapter: dict[str, list] = {}
        for q in approved:
            by_chapter.setdefault((q.chapter or "").strip().lower(), []).append(q)
        missing = [c for c, _ in weights if c.lower() not in by_chapter]
        if missing:
            raise HTTPException(
                status_code=422,
                detail=f"No approved questions for chapter(s): {', '.join(missing)}",
            )

        targets = self._chapter_targets(body.total_marks, weights)
        selected, chapters, shortfalls = [], [], []
        for (chapter, weight), target in zip(weights, targets):
            picked = self._pick_for_chapter(by_chapter[chapter.lower()], target)
            got = sum(q.marks for q in picked)
            chapters.append(
                {"chapter": chapter, "weight_percent": weight, "target_marks": target, "assembled_marks": got}
            )
            if got < target:
                shortfalls.append(
                    {"chapter": chapter, "target_marks": target, "assembled_marks": got, "missing_marks": target - got}
                )
            selected.extend(
                {
                    "id": str(q.id),
                    "chapter": q.chapter,
                    "marks": q.marks,
                    "difficulty": q.difficulty,
                    "type": "mcq" if q.options else "written",
                    "stem": q.stem,
                }
                for q in picked
            )
        return {
            "subject": body.subject,
            "target_marks": body.total_marks,
            "assembled_marks": sum(q["marks"] for q in selected),
            "questions": selected,
            "chapters": chapters,
            "shortfalls": shortfalls,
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

    @staticmethod
    def _snapshot_question(question, cleaned_marks: dict[str, int] | None = None) -> dict:
        marks = (
            cleaned_marks.get(str(question.id), question.marks)
            if cleaned_marks
            else question.marks
        )
        return {
            "id": str(question.id),
            "stem": question.stem,
            "options": list(question.options) if question.options is not None else None,
            "correct_option": question.correct_option,
            "marks": int(marks),
            "chapter": question.chapter,
            "topic": question.topic,
            "difficulty": question.difficulty,
        }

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
        snapshots: list[dict] | None = None
        if body.publish or body.question_ids:
            approved = await self.papers.list_approved_questions(
                class_level=body.class_level, subject=body.subject, school_id=school_id
            )
            if body.question_ids:
                by_id = {q.id: q for q in approved}
                wanted = set(body.question_ids)
                if not wanted.issubset(by_id.keys()) and body.publish:
                    raise HTTPException(status_code=409, detail="Some picked questions are not approved for this class and subject")
                approved = [by_id[qid] for qid in body.question_ids if qid in by_id]
            if body.publish and not approved:
                raise HTTPException(status_code=409, detail="No approved questions for this class and subject")
            if body.publish:
                total_marks = sum(
                    cleaned_marks.get(str(q.id), q.marks) if cleaned_marks else q.marks
                    for q in approved
                )
            if approved:
                snapshots = [self._snapshot_question(q, cleaned_marks) for q in approved]
        exam = Exam(
            title=body.title,
            school_id=school_id,
            class_level=body.class_level,
            section=body.section.strip() if body.section and body.section.strip() else "All",
            subject=body.subject,
            duration_minutes=body.duration_minutes,
            late_entry_minutes=body.late_entry_minutes,
            total_marks=total_marks,
            question_ids=[str(i) for i in body.question_ids] if body.question_ids else None,
            question_marks=cleaned_marks,
            question_snapshots=snapshots,
            status="Live" if body.publish else "Scheduled",
            opens_at=opens_at,
            closes_at=closes_at,
            violation_policy=body.violation_policy,
            max_violations=body.max_violations,
        )
        created = await self.exams.create_exam(exam)
        if body.publish:
            await self._notify_published(created, school_id)
        return created

    async def _notify_published(self, exam: Exam, school_id: UUID) -> None:
        from app.repositories.notification_repo import NotificationRepository

        now = datetime.now(timezone.utc)
        if exam.opens_at is not None and exam.opens_at > now:
            when = f"opens {exam.opens_at:%d %b %Y %H:%M} UTC"
        else:
            when = "is open now"
        if exam.closes_at is not None:
            when += f", closes {exam.closes_at:%d %b %Y %H:%M} UTC"
        await NotificationRepository(self.exams.db).emit_safe(
            school_id=school_id,
            target_role="Student",
            title="New Examination Published",
            detail=f"{exam.title} ({exam.subject}, {exam.duration_minutes} min) {when}.",
            path="/student/exams",
        )

    @staticmethod
    def is_student_eligible(student, exam: Exam) -> bool:
        """Check whether a student's class_level and section match the exam.

        Legacy accounts with NULL class_level or section remain eligible so
        existing seeded demo accounts are not locked out.
        """
        if student is None:
            return True
        if getattr(student, "class_level", None) is not None and student.class_level != exam.class_level:
            return False
        exam_sec = (getattr(exam, "section", None) or "All").strip()
        stu_sec = (getattr(student, "section", None) or "").strip()
        if exam_sec and exam_sec.lower() != "all" and stu_sec and stu_sec.lower() != exam_sec.lower():
            return False
        return True

    async def start_exam(
        self,
        exam_id: UUID,
        student_id: UUID,
        student_name: str,
        school_id: UUID,
        student=None,
    ) -> ExamStartResponse:
        exam = await self.exams.get_exam(exam_id)
        if not exam or exam.school_id != school_id:
            raise HTTPException(status_code=404, detail="Examination not found")
        if not self.is_student_eligible(student, exam):
            raise HTTPException(
                status_code=403,
                detail="You are not eligible for this examination (class or section mismatch)",
            )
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

        late_mins = getattr(exam, "late_entry_minutes", None)
        if exam.opens_at is not None and late_mins is not None and late_mins > 0:
            cutoff = exam.opens_at + timedelta(minutes=late_mins)
            if now > cutoff:
                raise HTTPException(
                    status_code=403,
                    detail="Late entry window has closed for this examination",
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
        """Frozen snapshot questions when present; fall back to live bank for legacy exams."""
        snapshots = getattr(exam, "question_snapshots", None)
        if snapshots:
            return [
                SimpleNamespace(
                    id=UUID(str(item["id"])) if item.get("id") else None,
                    stem=item.get("stem", ""),
                    options=item.get("options"),
                    correct_option=item.get("correct_option"),
                    marks=int(item.get("marks", 0)),
                    chapter=item.get("chapter", ""),
                    topic=item.get("topic", ""),
                    difficulty=item.get("difficulty", "Medium"),
                    ai_explanation=item.get("ai_explanation"),
                )
                for item in snapshots
            ]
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
        # Keys are stored namespaced per attempt so one student can never collide with
        # another's; rows written before this change hold the plain key, so check both.
        scoped_key = f"{body.attempt_id}:{body.idempotency_key}"
        if len(scoped_key) > 255:  # column is String(255)
            import hashlib

            digest = hashlib.sha256(body.idempotency_key.encode()).hexdigest()
            scoped_key = f"{body.attempt_id}:{digest}"
        for candidate in (scoped_key, body.idempotency_key):
            existing = await self.exams.get_attempt_by_idempotency(candidate)
            if existing and existing.id == body.attempt_id:
                return existing

        locked = await acquire_submit_lock(scoped_key)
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
            idempotency_key=scoped_key,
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
        try:
            return await self.exams.save_attempt(attempt)
        except IntegrityError:
            await self.exams.db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This submission key was already used. Please reload and try again.",
            )

    async def close_expired_attempts(
        self, school_id: UUID | None = None, exam_id: UUID | None = None, limit: int = 200
    ) -> int:
        """Finalise every open attempt whose deadline has passed, so scripts are ready at once."""
        expired = await self.exams.list_expired_attempts(
            datetime.now(timezone.utc), school_id=school_id, exam_id=exam_id, limit=limit
        )
        exam_ids = list({attempt.exam_id for attempt in expired})
        exams = await self.exams.get_exams_by_ids(exam_ids, school_id=school_id)
        for attempt in expired:
            await self.finalize_attempt(attempt, exams.get(attempt.exam_id), "timeout")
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
        from app.repositories.notification_repo import NotificationRepository

        if attempt.appeal_status == "Resolved":
            await NotificationRepository(self.exams.db).emit_safe(
                school_id=school_id,
                target_user_id=attempt.student_id,
                title="Re-evaluation Completed",
                detail=f"{exam.title} has been reviewed by your teacher. Please review and confirm your marks.",
                path=f"/student/results?attemptId={attempt.id}",
            )
        else:
            await NotificationRepository(self.exams.db).emit_safe(
                school_id=school_id,
                target_user_id=attempt.student_id,
                title="Result Released",
                detail=f"Your marks for {exam.title} are available.",
                path="/student/results",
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
