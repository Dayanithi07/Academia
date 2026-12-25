from datetime import datetime, timezone
from difflib import SequenceMatcher
import re
from uuid import UUID
from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.question_bank import DuplicateFlag, Paper, Question, QuestionVersion
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import QuestionCreate, QuestionUpdate


def _normalize_stem(text: str) -> str:
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9\s]", " ", text.lower())).strip()


def _stem_similarity(a: str, b: str) -> float:
    na, nb = _normalize_stem(a), _normalize_stem(b)
    if not na or not nb:
        return 0.0
    seq = SequenceMatcher(None, na, nb).ratio()
    ta, tb = set(na.split()), set(nb.split())
    jaccard = len(ta & tb) / max(1, len(ta | tb))
    return max(seq, jaccard)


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
        if school_id is not None:
            await self._flag_text_duplicates(paper_id, school_id)
        return await self.repo.save_paper(paper)

    async def _flag_text_duplicates(self, paper_id: UUID, school_id: UUID) -> None:
        paper_qs = await self.repo.list_paper_questions(paper_id, school_id=school_id)
        if not paper_qs:
            return
        all_school_qs = (
            await self.repo.db.execute(
                select(Question).where(
                    Question.school_id == school_id,
                    Question.paper_id != paper_id,
                )
            )
        ).scalars().all()
        if not all_school_qs:
            return
        existing_flags = (
            await self.repo.db.execute(
                select(DuplicateFlag).where(DuplicateFlag.school_id == school_id)
            )
        ).scalars().all()
        seen_pairs = {
            (f.source_question_id, f.candidate_question_id) for f in existing_flags
        } | {(f.candidate_question_id, f.source_question_id) for f in existing_flags}
        already_checked_candidates = {f.candidate_question_id for f in existing_flags}

        for pq in paper_qs:
            # Skip recomputation if this question already has saved duplicate flags from upload
            if pq.id in already_checked_candidates:
                continue
            for other in all_school_qs:
                if (pq.id, other.id) in seen_pairs:
                    continue
                sim = _stem_similarity(pq.stem, other.stem)
                if sim >= 0.72:
                    seen_pairs.add((pq.id, other.id))
                    self.repo.db.add(
                        DuplicateFlag(
                            school_id=school_id,
                            source_question_id=other.id,
                            candidate_question_id=pq.id,
                            similarity_score=round(sim, 4),
                            resolution="Pending",
                        )
                    )

    async def accept_unique_questions(self, paper_id: UUID, school_id: UUID) -> dict:
        paper = await self.repo.get_paper(paper_id, school_id=school_id)
        if not paper:
            raise HTTPException(status_code=404, detail="Paper not found")
        if paper.status != "Submitted":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only Submitted papers can accept unique questions",
            )
        questions = await self.repo.list_paper_questions(paper_id, school_id=school_id)
        q_ids = [q.id for q in questions]
        active_flags = (
            await self.repo.db.execute(
                select(DuplicateFlag).where(
                    DuplicateFlag.school_id == school_id,
                    DuplicateFlag.resolution.in_(["Pending", "TeacherReview"]),
                    DuplicateFlag.candidate_question_id.in_(q_ids),
                )
            )
        ).scalars().all() if q_ids else []
        flagged_ids = {f.candidate_question_id for f in active_flags}
        accepted_count = 0
        for q in questions:
            if q.id not in flagged_ids and q.status != "Approved":
                q.status = "Approved"
                accepted_count += 1
        await self.repo.save_paper(paper)
        return {
            "paper_id": str(paper.id),
            "accepted_count": accepted_count,
            "flagged_count": len(flagged_ids),
            "paper_status": paper.status,
        }

    async def respond_to_duplicate(
        self,
        flag_id: UUID,
        school_id: UUID,
        action: str,
        note: str | None = None,
    ) -> tuple[DuplicateFlag, Question | None, Paper | None]:
        from sqlalchemy import delete as sql_delete

        flag = (
            await self.repo.db.execute(
                select(DuplicateFlag).where(
                    DuplicateFlag.id == flag_id,
                    DuplicateFlag.school_id == school_id,
                )
            )
        ).scalar_one_or_none()
        if not flag:
            raise HTTPException(status_code=404, detail="Duplicate flag not found")
        if flag.resolution != "TeacherReview":
            raise HTTPException(
                status_code=409,
                detail="This duplicate is not currently awaiting teacher review",
            )
        candidate = await self.repo.get_question(flag.candidate_question_id, school_id=school_id)
        paper = await self.repo.get_paper(candidate.paper_id, school_id=school_id) if candidate else None

        if action == "remove":
            flag.resolution = "Removed"
            if candidate:
                await self.repo.db.execute(
                    sql_delete(QuestionVersion).where(
                        QuestionVersion.question_id == candidate.id,
                        QuestionVersion.school_id == school_id,
                    )
                )
                await self.repo.db.delete(candidate)
        else:
            if not note or len(note.strip()) < 3:
                raise HTTPException(
                    status_code=422,
                    detail="Please provide a note (at least 3 characters) to keep this question",
                )
            flag.teacher_note = note.strip()
            flag.resolution = "TeacherKept"

        await self.repo.db.commit()
        await self.repo.db.refresh(flag)
        from app.core import cache_policy

        await cache_policy.papers_changed(school_id)
        return flag, candidate, paper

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
