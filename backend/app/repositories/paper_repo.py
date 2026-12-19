from uuid import UUID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.question_bank import DuplicateFlag, Paper, Question


class PaperRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_paper(self, paper: Paper) -> Paper:
        self.db.add(paper)
        await self.db.commit()
        await self.db.refresh(paper)
        return paper

    async def list_papers(self, status: str | None = None) -> list[Paper]:
        stmt = select(Paper)
        if status:
            stmt = stmt.where(Paper.status == status)
        res = await self.db.execute(stmt.order_by(Paper.created_at.desc()))
        return list(res.scalars().all())

    async def get_paper(self, paper_id: UUID) -> Paper | None:
        res = await self.db.execute(select(Paper).where(Paper.id == paper_id))
        return res.scalar_one_or_none()

    async def save_paper(self, paper: Paper) -> Paper:
        await self.db.commit()
        await self.db.refresh(paper)
        return paper

    async def list_paper_questions(self, paper_id: UUID) -> list[Question]:
        res = await self.db.execute(
            select(Question).where(Question.paper_id == paper_id)
        )
        return list(res.scalars().all())

    async def get_question(self, question_id: UUID) -> Question | None:
        res = await self.db.execute(select(Question).where(Question.id == question_id))
        return res.scalar_one_or_none()

    async def create_question(self, question: Question) -> Question:
        self.db.add(question)
        await self.db.commit()
        await self.db.refresh(question)
        return question

    async def save_question(self, question: Question) -> Question:
        await self.db.commit()
        await self.db.refresh(question)
        return question

    async def list_approved_questions(
        self,
        *,
        board: str | None = None,
        class_level: int | None = None,
        subject: str | None = None,
        chapter: str | None = None,
        difficulty: str | None = None,
    ) -> list[Question]:
        stmt = select(Question).where(Question.status == "Approved")
        if board:
            stmt = stmt.where(Question.board == board)
        if class_level:
            stmt = stmt.where(Question.class_level == class_level)
        if subject:
            stmt = stmt.where(Question.subject == subject)
        if chapter:
            stmt = stmt.where(Question.chapter == chapter)
        if difficulty:
            stmt = stmt.where(Question.difficulty == difficulty)
        res = await self.db.execute(stmt.order_by(Question.created_at.desc()))
        return list(res.scalars().all())

    async def list_duplicates(self) -> list[DuplicateFlag]:
        res = await self.db.execute(
            select(DuplicateFlag).order_by(DuplicateFlag.created_at.desc())
        )
        return list(res.scalars().all())

    async def resolve_duplicate(
        self, flag_id: UUID, resolution: str
    ) -> DuplicateFlag | None:
        res = await self.db.execute(
            select(DuplicateFlag).where(DuplicateFlag.id == flag_id)
        )
        flag = res.scalar_one_or_none()
        if flag:
            flag.resolution = resolution
            await self.db.commit()
            await self.db.refresh(flag)
        return flag
