from uuid import UUID
from datetime import datetime
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy
from app.models.exam import AttemptEvent, Exam, ExamAttempt


class ExamRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_exam(self, exam: Exam) -> Exam:
        self.db.add(exam)
        await self.db.commit()
        await self.db.refresh(exam)
        await cache_policy.exams_changed(exam.school_id)
        return exam

    async def list_exams(self, school_id: UUID | None = None) -> list[Exam]:
        stmt = select(Exam)
        if school_id:
            stmt = stmt.where(Exam.school_id == school_id)
        res = await self.db.execute(stmt.order_by(Exam.created_at.desc()))
        return list(res.scalars().all())

    async def get_exam(
        self, exam_id: UUID, school_id: UUID | None = None
    ) -> Exam | None:
        stmt = select(Exam).where(Exam.id == exam_id)
        if school_id:
            stmt = stmt.where(Exam.school_id == school_id)
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def get_exams_by_ids(
        self, exam_ids: list[UUID], school_id: UUID | None = None
    ) -> dict[UUID, Exam]:
        if not exam_ids:
            return {}
        stmt = select(Exam).where(Exam.id.in_(exam_ids))
        if school_id:
            stmt = stmt.where(Exam.school_id == school_id)
        res = await self.db.execute(stmt)
        return {exam.id: exam for exam in res.scalars().all()}

    async def save_exam(self, exam: Exam) -> Exam:
        await self.db.commit()
        await self.db.refresh(exam)
        await cache_policy.exams_changed(exam.school_id)
        return exam

    async def delete_exam(self, exam_id: UUID, school_id: UUID) -> Exam | None:
        exam = await self.get_exam(exam_id, school_id=school_id)
        if not exam:
            return None
        await self.db.execute(
            delete(AttemptEvent).where(
                AttemptEvent.exam_id == exam_id, AttemptEvent.school_id == school_id
            )
        )
        await self.db.execute(
            delete(ExamAttempt).where(
                ExamAttempt.exam_id == exam_id, ExamAttempt.school_id == school_id
            )
        )
        await self.db.delete(exam)
        await self.db.commit()
        await cache_policy.exams_changed(school_id)
        return exam

    async def list_used_question_ids(self, school_id: UUID) -> list[str]:
        exams = await self.list_exams(school_id)
        seen: set[str] = set()
        ordered: list[str] = []
        for exam in exams:
            for qid in exam.question_ids or []:
                s = str(qid)
                if s not in seen:
                    seen.add(s)
                    ordered.append(s)
        return ordered

    async def create_attempt(self, attempt: ExamAttempt) -> ExamAttempt:
        self.db.add(attempt)
        await self.db.commit()
        await self.db.refresh(attempt)
        await cache_policy.student_changed(attempt.student_id)
        return attempt

    async def get_attempt(
        self, attempt_id: UUID, school_id: UUID | None = None
    ) -> ExamAttempt | None:
        stmt = select(ExamAttempt).where(ExamAttempt.id == attempt_id)
        if school_id:
            stmt = stmt.where(ExamAttempt.school_id == school_id)
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def get_attempt_by_idempotency(
        self, idempotency_key: str
    ) -> ExamAttempt | None:
        res = await self.db.execute(
            select(ExamAttempt).where(ExamAttempt.idempotency_key == idempotency_key)
        )
        return res.scalars().first()

    async def list_attempts_for_exam(
        self, exam_id: UUID, school_id: UUID | None = None
    ) -> list[ExamAttempt]:
        stmt = select(ExamAttempt).where(ExamAttempt.exam_id == exam_id)
        if school_id:
            stmt = stmt.where(ExamAttempt.school_id == school_id)
        res = await self.db.execute(stmt.order_by(ExamAttempt.created_at.desc()))
        return list(res.scalars().all())

    async def list_student_attempts(
        self, student_id: UUID, school_id: UUID | None = None
    ) -> list[ExamAttempt]:
        stmt = select(ExamAttempt).where(ExamAttempt.student_id == student_id)
        if school_id:
            stmt = stmt.where(ExamAttempt.school_id == school_id)
        res = await self.db.execute(stmt.order_by(ExamAttempt.created_at.desc()))
        return list(res.scalars().all())

    async def save_attempt(self, attempt: ExamAttempt) -> ExamAttempt:
        await self.db.commit()
        await self.db.refresh(attempt)
        await cache_policy.student_changed(attempt.student_id)
        return attempt

    async def list_expired_attempts(
        self,
        now: datetime,
        school_id: UUID | None = None,
        exam_id: UUID | None = None,
        limit: int = 200,
    ) -> list[ExamAttempt]:
        stmt = select(ExamAttempt).where(
            ExamAttempt.status == "In Progress",
            ExamAttempt.deadline_at.is_not(None),
            ExamAttempt.deadline_at <= now,
        )
        if school_id:
            stmt = stmt.where(ExamAttempt.school_id == school_id)
        if exam_id:
            stmt = stmt.where(ExamAttempt.exam_id == exam_id)
        res = await self.db.execute(stmt.limit(limit))
        return list(res.scalars().all())

    async def count_events(self, attempt_id: UUID) -> int:
        res = await self.db.execute(
            select(func.count()).select_from(AttemptEvent).where(AttemptEvent.attempt_id == attempt_id)
        )
        return int(res.scalar_one())

    async def add_events(
        self, events: list[AttemptEvent], attempt: ExamAttempt, counted: int
    ) -> None:
        self.db.add_all(events)
        attempt.violation_count = (attempt.violation_count or 0) + counted
        await self.db.commit()
        await self.db.refresh(attempt)

    async def list_events_for_exam(
        self, exam_id: UUID, school_id: UUID
    ) -> list[AttemptEvent]:
        res = await self.db.execute(
            select(AttemptEvent)
            .where(AttemptEvent.exam_id == exam_id, AttemptEvent.school_id == school_id)
            .order_by(AttemptEvent.occurred_at)
        )
        return list(res.scalars().all())

    async def list_closing_exams(self, now: datetime, since: datetime) -> list[Exam]:
        res = await self.db.execute(
            select(Exam).where(
                Exam.status == "Live", Exam.closes_at.is_not(None),
                Exam.closes_at <= now, Exam.closes_at > since,
            )
        )
        return list(res.scalars().all())
