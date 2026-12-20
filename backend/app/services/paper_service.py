from uuid import UUID
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.question_bank import Paper, Question
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import QuestionCreate, QuestionUpdate


class PaperService:
    def __init__(self, db: AsyncSession) -> None:
        self.repo = PaperRepository(db)

    async def submit_paper(self, paper_id: UUID) -> Paper:
        paper = await self.repo.get_paper(paper_id)
        if not paper:
            raise HTTPException(status_code=404, detail="Paper not found")
        if paper.status not in ("Draft", "Rejected"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot submit paper in '{paper.status}' status",
            )
        paper.status = "Submitted"
        return await self.repo.save_paper(paper)

    async def approve_paper(self, paper_id: UUID) -> Paper:
        paper = await self.repo.get_paper(paper_id)
        if not paper:
            raise HTTPException(status_code=404, detail="Paper not found")
        if paper.status != "Submitted":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only Submitted papers can be approved",
            )
        paper.status = "Approved"
        questions = await self.repo.list_paper_questions(paper_id)
        for q in questions:
            q.status = "Approved"
        return await self.repo.save_paper(paper)

    async def reject_paper(self, paper_id: UUID, feedback: str) -> Paper:
        paper = await self.repo.get_paper(paper_id)
        if not paper:
            raise HTTPException(status_code=404, detail="Paper not found")
        if paper.status != "Submitted":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only Submitted papers can be rejected",
            )
        paper.status = "Rejected"
        paper.hod_feedback = feedback.strip()
        return await self.repo.save_paper(paper)

    async def update_question(
        self, question_id: UUID, data: QuestionUpdate
    ) -> Question:
        q = await self.repo.get_question(question_id)
        if not q:
            raise HTTPException(status_code=404, detail="Question not found")
        for field, value in data.model_dump(exclude_unset=True).items():
            setattr(q, field, value)
        return await self.repo.save_question(q)

    async def add_question(
        self, paper_id: UUID, school_id: UUID, data: QuestionCreate
    ) -> Question:
        paper = await self.repo.get_paper(paper_id)
        if not paper:
            raise HTTPException(status_code=404, detail="Paper not found")
        q = Question(
            paper_id=paper_id,
            school_id=school_id,
            stem=data.stem,
            board=data.board,
            class_level=data.class_level,
            subject=data.subject,
            chapter=data.chapter,
            topic=data.topic,
            marks=data.marks,
            difficulty=data.difficulty,
            confidence=1.0,
            status="Draft",
            options=data.options,
            correct_option=data.correct_option,
        )
        return await self.repo.create_question(q)
