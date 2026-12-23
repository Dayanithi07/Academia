from uuid import UUID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy
from app.models.exam import Exam, ExamAttempt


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

    async def save_exam(self, exam: Exam) -> Exam:
        await self.db.commit()
        await self.db.refresh(exam)
        await cache_policy.exams_changed(exam.school_id)
        return exam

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
        return res.scalar_one_or_none()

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
