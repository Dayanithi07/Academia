from uuid import UUID
from sqlalchemy import delete, func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy
from app.models.question_bank import DuplicateFlag, Paper, Question, QuestionVersion


class PaperRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def create_paper(self, paper: Paper) -> Paper:
        self.db.add(paper)
        await self.db.commit()
        await self.db.refresh(paper)
        await cache_policy.papers_changed(paper.school_id)
        return paper

    async def list_papers(
        self,
        status: str | None = None,
        school_id: UUID | None = None,
        limit: int | None = None,
        offset: int = 0,
    ) -> list[Paper]:
        stmt = select(Paper)
        if school_id:
            stmt = stmt.where(Paper.school_id == school_id)
        if status:
            stmt = stmt.where(Paper.status == status)
        # id breaks ties so pages never overlap or skip rows
        stmt = stmt.order_by(Paper.created_at.desc(), Paper.id)
        if limit is not None:
            stmt = stmt.limit(limit).offset(offset)
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def count_papers(self, status: str | None = None, school_id: UUID | None = None) -> int:
        stmt = select(func.count()).select_from(Paper)
        if school_id:
            stmt = stmt.where(Paper.school_id == school_id)
        if status:
            stmt = stmt.where(Paper.status == status)
        return int((await self.db.execute(stmt)).scalar_one())

    async def get_papers_by_ids(self, paper_ids: list[UUID]) -> dict[UUID, Paper]:
        if not paper_ids:
            return {}
        res = await self.db.execute(select(Paper).where(Paper.id.in_(paper_ids)))
        return {p.id: p for p in res.scalars().all()}

    async def get_paper(
        self, paper_id: UUID, school_id: UUID | None = None
    ) -> Paper | None:
        stmt = select(Paper).where(Paper.id == paper_id)
        if school_id:
            stmt = stmt.where(Paper.school_id == school_id)
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def save_paper(self, paper: Paper) -> Paper:
        await self.db.commit()
        await self.db.refresh(paper)
        await cache_policy.papers_changed(paper.school_id)
        return paper

    async def delete_paper(self, paper_id: UUID, school_id: UUID) -> Paper | None:
        paper = await self.get_paper(paper_id, school_id=school_id)
        if not paper:
            return None
        q_ids = list(
            (
                await self.db.execute(
                    select(Question.id).where(
                        Question.paper_id == paper_id, Question.school_id == school_id
                    )
                )
            )
            .scalars()
            .all()
        )
        if q_ids:
            await self.db.execute(
                delete(DuplicateFlag).where(
                    DuplicateFlag.school_id == school_id,
                    or_(
                        DuplicateFlag.source_question_id.in_(q_ids),
                        DuplicateFlag.candidate_question_id.in_(q_ids),
                    ),
                )
            )
        await self.db.execute(
            delete(QuestionVersion).where(
                QuestionVersion.paper_id == paper_id, QuestionVersion.school_id == school_id
            )
        )
        await self.db.execute(
            delete(Question).where(
                Question.paper_id == paper_id, Question.school_id == school_id
            )
        )
        await self.db.delete(paper)
        await self.db.commit()
        await cache_policy.papers_changed(school_id)
        return paper

    async def list_paper_questions(
        self, paper_id: UUID, school_id: UUID | None = None
    ) -> list[Question]:
        stmt = select(Question).where(Question.paper_id == paper_id)
        if school_id:
            stmt = stmt.where(Question.school_id == school_id)
        res = await self.db.execute(stmt)
        return list(res.scalars().all())

    async def get_question(
        self, question_id: UUID, school_id: UUID | None = None
    ) -> Question | None:
        stmt = select(Question).where(Question.id == question_id)
        if school_id:
            stmt = stmt.where(Question.school_id == school_id)
        res = await self.db.execute(stmt)
        return res.scalar_one_or_none()

    async def count_questions_by_paper(
        self, school_id: UUID, paper_ids: list[UUID] | None = None
    ) -> dict[UUID, int]:
        stmt = select(Question.paper_id, func.count()).where(Question.school_id == school_id)
        if paper_ids is not None:
            if not paper_ids:
                return {}
            stmt = stmt.where(Question.paper_id.in_(paper_ids))
        res = await self.db.execute(stmt.group_by(Question.paper_id))
        return {paper_id: count for paper_id, count in res.all()}

    async def get_questions(
        self, question_ids: list[UUID], school_id: UUID | None = None
    ) -> dict[UUID, Question]:
        if not question_ids:
            return {}
        stmt = select(Question).where(Question.id.in_(question_ids))
        if school_id:
            stmt = stmt.where(Question.school_id == school_id)
        res = await self.db.execute(stmt)
        return {q.id: q for q in res.scalars().all()}

    async def create_question(self, question: Question) -> Question:
        self.db.add(question)
        await self.db.commit()
        await self.db.refresh(question)
        await cache_policy.papers_changed(question.school_id)
        return question

    async def save_question(self, question: Question) -> Question:
        await self.db.commit()
        await self.db.refresh(question)
        await cache_policy.papers_changed(question.school_id)
        return question

    async def list_question_versions(
        self, question_id: UUID, school_id: UUID
    ) -> list[QuestionVersion]:
        res = await self.db.execute(
            select(QuestionVersion)
            .where(
                QuestionVersion.question_id == question_id,
                QuestionVersion.school_id == school_id,
            )
            .order_by(QuestionVersion.version.desc())
        )
        return list(res.scalars().all())

    async def create_question_version(
        self, version_row: QuestionVersion
    ) -> QuestionVersion:
        self.db.add(version_row)
        await self.db.flush()
        return version_row

    async def list_pending_question_edits(self, school_id: UUID) -> list[Question]:
        res = await self.db.execute(
            select(Question)
            .where(Question.school_id == school_id, Question.edit_status == "Pending")
            .order_by(Question.updated_at.desc())
        )
        return list(res.scalars().all())

    async def list_approved_questions(
        self,
        *,
        board: str | None = None,
        class_level: int | None = None,
        subject: str | None = None,
        chapter: str | None = None,
        difficulty: str | None = None,
        school_id: UUID | None = None,
        school_ids: list[UUID] | None = None,
    ) -> list[Question]:
        stmt = select(Question).where(Question.status == "Approved")
        public_paper_ids = select(Paper.id).where(
            Paper.status == "Approved",
            Paper.visibility == "Public",
            Paper.admin_approval_status == "Approved",
        )
        if school_ids is not None:
            if not school_ids:
                stmt = stmt.where(Question.paper_id.in_(public_paper_ids))
            else:
                stmt = stmt.where(
                    or_(
                        Question.school_id.in_(school_ids),
                        Question.paper_id.in_(public_paper_ids),
                    )
                )
        elif school_id:
            stmt = stmt.where(Question.school_id == school_id)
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

    async def list_duplicates(self, school_id: UUID | None = None) -> list[DuplicateFlag]:
        stmt = select(DuplicateFlag)
        if school_id:
            stmt = stmt.where(DuplicateFlag.school_id == school_id)
        res = await self.db.execute(stmt.order_by(DuplicateFlag.created_at.desc()))
        return list(res.scalars().all())

    async def resolve_duplicate(
        self,
        flag_id: UUID,
        resolution: str,
        school_id: UUID | None = None,
        hod_note: str | None = None,
    ) -> DuplicateFlag | None:
        stmt = select(DuplicateFlag).where(DuplicateFlag.id == flag_id)
        if school_id:
            stmt = stmt.where(DuplicateFlag.school_id == school_id)
        res = await self.db.execute(stmt)
        flag = res.scalar_one_or_none()
        if flag:
            flag.resolution = resolution
            if hod_note is not None:
                flag.hod_note = hod_note.strip() or None
            await self.db.commit()
            await self.db.refresh(flag)
            await cache_policy.duplicates_changed(flag.school_id)
        return flag
