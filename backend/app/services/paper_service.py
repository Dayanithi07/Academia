from datetime import datetime, timezone
from uuid import UUID
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.question_bank import Paper, Question, QuestionVersion
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import QuestionCreate, QuestionUpdate


class PaperService:
    def __init__(self, db: AsyncSession) -> None:
        self.repo = PaperRepository(db)

    async def submit_paper(
        self, paper_id: UUID, school_id: UUID | None = None
    ) -> Paper:
        paper = await self.repo.get_paper(paper_id, school_id=school_id)
        if not paper:
            raise HTTPException(status_code=404, detail="Paper not found")
        if paper.status not in ("Draft", "Rejected"):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Cannot submit paper in '{paper.status}' status",
            )
        paper.status = "Submitted"
        return await self.repo.save_paper(paper)

    async def approve_paper(
        self,
        paper_id: UUID,
        school_id: UUID,
        visibility: str = "Private",
        approver_id: UUID | None = None,
    ) -> Paper:
        paper = await self.repo.get_paper(paper_id)
        if not paper or paper.school_id != school_id:
            raise HTTPException(status_code=404, detail="Paper not found")
        if approver_id is not None and paper.uploaded_by_id == approver_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You cannot approve a paper you uploaded yourself",
            )
        if paper.status != "Submitted":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only Submitted papers can be approved",
            )
        paper.status = "Approved"
        paper.visibility = visibility
        paper.admin_approval_status = "Pending" if visibility == "Public" else "None"
        questions = await self.repo.list_paper_questions(paper_id, school_id=school_id)
        for q in questions:
            q.status = "Approved"
        return await self.repo.save_paper(paper)

    async def reject_paper(self, paper_id: UUID, feedback: str, school_id: UUID) -> Paper:
        paper = await self.repo.get_paper(paper_id)
        if not paper or paper.school_id != school_id:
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
        self,
        question_id: UUID,
        data: QuestionUpdate,
        school_id: UUID | None = None,
        editor_id: UUID | None = None,
    ) -> Question:
        q = await self.repo.get_question(question_id, school_id=school_id)
        if not q:
            raise HTTPException(status_code=404, detail="Question not found")
        updates = data.model_dump(exclude_unset=True)
        tracked_fields = ("stem", "chapter", "topic", "marks", "difficulty", "options", "correct_option")
        proposed = {
            field: updates[field] if field in updates else getattr(q, field)
            for field in tracked_fields
        }
        changed_fields = [
            field for field in tracked_fields if proposed[field] != getattr(q, field)
        ]
        if q.status == "Approved":
            # Stage edits in pending_edit so the live approved Question Bank stays unchanged until HOD approves.
            if not changed_fields:
                q.pending_edit = None
                q.edit_status = "None"
                q.edit_feedback = None
                return await self.repo.save_question(q)
            q.pending_edit = {
                **proposed,
                "changed_fields": changed_fields,
                "editor_id": str(editor_id) if editor_id else None,
                "edited_at": datetime.now(timezone.utc).isoformat(),
            }
            q.edit_status = "Pending"
            q.edit_feedback = None
            return await self.repo.save_question(q)
        if changed_fields and school_id is not None:
            existing_versions = await self.repo.list_question_versions(q.id, school_id)
            if not existing_versions:
                await self.repo.create_question_version(
                    QuestionVersion(
                        question_id=q.id,
                        paper_id=q.paper_id,
                        school_id=q.school_id,
                        version=q.version,
                        stem=q.stem,
                        chapter=q.chapter,
                        topic=q.topic,
                        marks=q.marks,
                        difficulty=q.difficulty,
                        options=q.options,
                        correct_option=q.correct_option,
                        change_summary="Initial version",
                    )
                )
        for field, value in updates.items():
            setattr(q, field, value)
        if changed_fields and school_id is not None:
            q.version += 1
            await self.repo.create_question_version(
                QuestionVersion(
                    question_id=q.id,
                    paper_id=q.paper_id,
                    school_id=q.school_id,
                    version=q.version,
                    stem=q.stem,
                    chapter=q.chapter,
                    topic=q.topic,
                    marks=q.marks,
                    difficulty=q.difficulty,
                    options=q.options,
                    correct_option=q.correct_option,
                    edited_by_id=editor_id,
                    change_summary=f"Saved: {', '.join(changed_fields)}",
                )
            )
        return await self.repo.save_question(q)

    async def approve_question_edit(
        self, question_id: UUID, school_id: UUID, approver_id: UUID
    ) -> Question:
        q = await self.repo.get_question(question_id, school_id=school_id)
        if not q:
            raise HTTPException(status_code=404, detail="Question not found")
        if q.edit_status != "Pending" or not q.pending_edit:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No pending edit to approve for this question",
            )
        existing_versions = await self.repo.list_question_versions(q.id, school_id)
        if not existing_versions:
            await self.repo.create_question_version(
                QuestionVersion(
                    question_id=q.id,
                    paper_id=q.paper_id,
                    school_id=q.school_id,
                    version=q.version,
                    stem=q.stem,
                    chapter=q.chapter,
                    topic=q.topic,
                    marks=q.marks,
                    difficulty=q.difficulty,
                    options=q.options,
                    correct_option=q.correct_option,
                    change_summary="Initial approved version",
                )
            )
        pending = q.pending_edit
        changed_fields = pending.get("changed_fields") or []
        for field in ("stem", "chapter", "topic", "marks", "difficulty", "options", "correct_option"):
            if field in pending:
                setattr(q, field, pending[field])
        q.version += 1
        editor_raw = pending.get("editor_id")
        await self.repo.create_question_version(
            QuestionVersion(
                question_id=q.id,
                paper_id=q.paper_id,
                school_id=q.school_id,
                version=q.version,
                stem=q.stem,
                chapter=q.chapter,
                topic=q.topic,
                marks=q.marks,
                difficulty=q.difficulty,
                options=q.options,
                correct_option=q.correct_option,
                edited_by_id=UUID(editor_raw) if editor_raw else None,
                approved_by_id=approver_id,
                change_summary=f"Updated: {', '.join(changed_fields)}" if changed_fields else "Approved edit",
            )
        )
        q.pending_edit = None
        q.edit_status = "None"
        q.edit_feedback = None
        return await self.repo.save_question(q)

    async def reject_question_edit(
        self, question_id: UUID, school_id: UUID, feedback: str
    ) -> Question:
        q = await self.repo.get_question(question_id, school_id=school_id)
        if not q:
            raise HTTPException(status_code=404, detail="Question not found")
        if q.edit_status != "Pending" or not q.pending_edit:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="No pending edit to reject for this question",
            )
        q.edit_status = "Rejected"
        q.edit_feedback = feedback.strip()
        return await self.repo.save_question(q)

    async def add_question(
        self, paper_id: UUID, school_id: UUID, data: QuestionCreate
    ) -> Question:
        paper = await self.repo.get_paper(paper_id, school_id=school_id)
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
