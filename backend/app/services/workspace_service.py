"""Business logic for Shared Teacher Workspaces (school-, subject-, and section-scoped)."""

from __future__ import annotations

from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.dependencies.auth import CurrentUser
from app.models.question_bank import Question
from app.models.workspace import (
    TeacherWorkspace,
    WorkspaceComment,
    WorkspaceItem,
    WorkspaceMember,
)
from app.repositories.notification_repo import NotificationRepository
from app.schemas.workspace import (
    WorkspaceCommentCreate,
    WorkspaceCommentOut,
    WorkspaceCreate,
    WorkspaceDetailOut,
    WorkspaceItemCreate,
    WorkspaceItemOut,
    WorkspaceItemUpdate,
    WorkspaceMemberOut,
    WorkspaceSummaryOut,
)
from app.services.audit_service import resolve_actor_name


def _infer_type(options: list[str] | None, marks: int) -> str:
    if options and len(options) >= 2:
        return "mcq"
    return "detailed" if marks >= 4 else "short"


def _member_out(m: WorkspaceMember) -> WorkspaceMemberOut:
    return WorkspaceMemberOut(
        id=str(m.id),
        user_id=str(m.user_id),
        user_name=m.user_name,
        role=m.role,
        joined_at=m.joined_at,
    )


def _item_out(i: WorkspaceItem) -> WorkspaceItemOut:
    return WorkspaceItemOut(
        id=str(i.id),
        source_question_id=str(i.source_question_id) if i.source_question_id else None,
        stem=i.stem,
        question_type=i.question_type,
        options=list(i.options) if i.options is not None else None,
        correct_option=i.correct_option,
        marks=i.marks,
        chapter=i.chapter,
        topic=i.topic,
        difficulty=i.difficulty,
        added_by_id=str(i.added_by_id),
        added_by_name=i.added_by_name,
        order_index=i.order_index,
        created_at=i.created_at,
    )


def _comment_out(c: WorkspaceComment) -> WorkspaceCommentOut:
    return WorkspaceCommentOut(
        id=str(c.id),
        author_id=str(c.author_id),
        author_name=c.author_name,
        body=c.body,
        created_at=c.created_at,
    )


class WorkspaceService:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def _get_owned(self, workspace_id: UUID, school_id: UUID) -> TeacherWorkspace:
        stmt = (
            select(TeacherWorkspace)
            .where(
                TeacherWorkspace.id == workspace_id,
                TeacherWorkspace.school_id == school_id,
            )
            .options(
                selectinload(TeacherWorkspace.members),
                selectinload(TeacherWorkspace.items),
                selectinload(TeacherWorkspace.comments),
            )
            .execution_options(populate_existing=True)
        )
        ws = (await self.db.execute(stmt)).scalar_one_or_none()
        if ws is None:
            raise HTTPException(status_code=404, detail="Workspace not found.")
        return ws

    async def _ensure_member(
        self, ws: TeacherWorkspace, actor: CurrentUser
    ) -> WorkspaceMember:
        actor_uid = UUID(actor.user_id)
        existing = next((m for m in ws.members if m.user_id == actor_uid), None)
        if existing is not None:
            return existing
        actor_name = await resolve_actor_name(self.db, actor.user_id)
        member = WorkspaceMember(
            workspace_id=ws.id,
            school_id=ws.school_id,
            user_id=actor_uid,
            user_name=actor_name,
            role="Editor",
        )
        self.db.add(member)
        await self.db.flush()
        return member

    def _to_detail(self, ws: TeacherWorkspace, actor_id: UUID) -> WorkspaceDetailOut:
        items = sorted(ws.items, key=lambda x: (x.order_index, x.created_at))
        return WorkspaceDetailOut(
            id=str(ws.id),
            title=ws.title,
            class_level=ws.class_level,
            subject=ws.subject,
            section=ws.section,
            status=ws.status,
            created_by_id=str(ws.created_by_id),
            created_by_name=ws.created_by_name,
            is_member=any(m.user_id == actor_id for m in ws.members),
            total_marks=sum(i.marks for i in items),
            members=[_member_out(m) for m in ws.members],
            items=[_item_out(i) for i in items],
            comments=[_comment_out(c) for c in ws.comments],
            created_at=ws.created_at,
            updated_at=ws.updated_at,
        )

    async def list_workspaces(
        self,
        actor: CurrentUser,
        subject: str | None = None,
        section: str | None = None,
        class_level: int | None = None,
    ) -> list[WorkspaceSummaryOut]:
        school_uid = UUID(actor.school_id)
        actor_uid = UUID(actor.user_id)
        stmt = (
            select(TeacherWorkspace)
            .where(TeacherWorkspace.school_id == school_uid)
            .options(
                selectinload(TeacherWorkspace.members),
                selectinload(TeacherWorkspace.items),
            )
            .order_by(TeacherWorkspace.updated_at.desc())
        )
        if subject:
            stmt = stmt.where(TeacherWorkspace.subject == subject)
        if section:
            stmt = stmt.where(TeacherWorkspace.section == section)
        if class_level is not None:
            stmt = stmt.where(TeacherWorkspace.class_level == class_level)
        rows = (await self.db.execute(stmt)).scalars().all()
        return [
            WorkspaceSummaryOut(
                id=str(ws.id),
                title=ws.title,
                class_level=ws.class_level,
                subject=ws.subject,
                section=ws.section,
                status=ws.status,
                created_by_id=str(ws.created_by_id),
                created_by_name=ws.created_by_name,
                member_count=len(ws.members),
                item_count=len(ws.items),
                total_marks=sum(i.marks for i in ws.items),
                is_member=any(m.user_id == actor_uid for m in ws.members),
                updated_at=ws.updated_at,
            )
            for ws in rows
        ]

    async def create_workspace(
        self, actor: CurrentUser, payload: WorkspaceCreate
    ) -> WorkspaceDetailOut:
        school_uid = UUID(actor.school_id)
        actor_uid = UUID(actor.user_id)
        actor_name = await resolve_actor_name(self.db, actor.user_id)
        ws = TeacherWorkspace(
            school_id=school_uid,
            title=payload.title.strip(),
            class_level=payload.class_level,
            subject=payload.subject.strip(),
            section=payload.section.strip() or "A",
            status="Draft",
            created_by_id=actor_uid,
            created_by_name=actor_name,
        )
        self.db.add(ws)
        await self.db.flush()
        self.db.add(
            WorkspaceMember(
                workspace_id=ws.id,
                school_id=school_uid,
                user_id=actor_uid,
                user_name=actor_name,
                role="Owner",
            )
        )
        await self.db.commit()
        return self._to_detail(await self._get_owned(ws.id, school_uid), actor_uid)

    async def get_workspace(
        self, workspace_id: UUID, actor: CurrentUser
    ) -> WorkspaceDetailOut:
        ws = await self._get_owned(workspace_id, UUID(actor.school_id))
        return self._to_detail(ws, UUID(actor.user_id))

    async def join_workspace(
        self, workspace_id: UUID, actor: CurrentUser
    ) -> WorkspaceDetailOut:
        school_uid = UUID(actor.school_id)
        ws = await self._get_owned(workspace_id, school_uid)
        await self._ensure_member(ws, actor)
        await self.db.commit()
        return self._to_detail(await self._get_owned(ws.id, school_uid), UUID(actor.user_id))

    async def add_item(
        self, workspace_id: UUID, actor: CurrentUser, payload: WorkspaceItemCreate
    ) -> WorkspaceItemOut:
        school_uid = UUID(actor.school_id)
        actor_uid = UUID(actor.user_id)
        ws = await self._get_owned(workspace_id, school_uid)
        await self._ensure_member(ws, actor)
        actor_name = await resolve_actor_name(self.db, actor.user_id)
        next_order = max((i.order_index for i in ws.items), default=-1) + 1

        if payload.source_question_id:
            try:
                qid = UUID(payload.source_question_id)
            except ValueError as exc:
                raise HTTPException(status_code=422, detail="Invalid source_question_id.") from exc
            q = (
                await self.db.execute(
                    select(Question).where(
                        Question.id == qid,
                        Question.school_id == school_uid,
                    )
                )
            ).scalar_one_or_none()
            if q is None:
                raise HTTPException(status_code=404, detail="Source question not found in your school.")
            opts = list(q.options) if q.options else None
            marks = payload.marks or q.marks
            item = WorkspaceItem(
                workspace_id=ws.id,
                school_id=ws.school_id,
                source_question_id=q.id,
                stem=q.stem,
                question_type=_infer_type(opts, marks),
                options=opts,
                correct_option=q.correct_option,
                marks=marks,
                chapter=q.chapter,
                topic=q.topic,
                difficulty=q.difficulty,
                added_by_id=actor_uid,
                added_by_name=actor_name,
                order_index=next_order,
            )
        else:
            if not payload.stem or not payload.stem.strip():
                raise HTTPException(status_code=422, detail="Question stem is required.")
            opts = [o.strip() for o in (payload.options or []) if o.strip()] or None
            if payload.question_type == "mcq" and (not opts or len(opts) < 2):
                raise HTTPException(status_code=422, detail="MCQ questions need at least 2 options.")
            marks = payload.marks or (1 if payload.question_type == "mcq" else 3 if payload.question_type == "short" else 5)
            item = WorkspaceItem(
                workspace_id=ws.id,
                school_id=ws.school_id,
                stem=payload.stem.strip(),
                question_type=payload.question_type,
                options=opts if payload.question_type == "mcq" else None,
                correct_option=payload.correct_option if payload.question_type == "mcq" else None,
                marks=marks,
                chapter=payload.chapter.strip() or "General",
                topic=payload.topic.strip() or "General",
                difficulty=payload.difficulty,
                added_by_id=actor_uid,
                added_by_name=actor_name,
                order_index=next_order,
            )

        self.db.add(item)
        await self.db.commit()
        await self.db.refresh(item)
        return _item_out(item)

    async def update_item(
        self,
        workspace_id: UUID,
        item_id: UUID,
        actor: CurrentUser,
        payload: WorkspaceItemUpdate,
    ) -> WorkspaceItemOut:
        ws = await self._get_owned(workspace_id, UUID(actor.school_id))
        await self._ensure_member(ws, actor)
        item = next((i for i in ws.items if i.id == item_id), None)
        if item is None:
            raise HTTPException(status_code=404, detail="Workspace question not found.")

        if payload.stem is not None:
            item.stem = payload.stem.strip()
        if payload.question_type is not None:
            item.question_type = payload.question_type
        if payload.options is not None:
            item.options = [o.strip() for o in payload.options if o.strip()] or None
        if payload.correct_option is not None:
            item.correct_option = payload.correct_option
        if payload.marks is not None:
            item.marks = payload.marks
        if payload.chapter is not None:
            item.chapter = payload.chapter.strip()
        if payload.topic is not None:
            item.topic = payload.topic.strip()
        if payload.difficulty is not None:
            item.difficulty = payload.difficulty
        if payload.order_index is not None:
            item.order_index = payload.order_index

        await self.db.commit()
        await self.db.refresh(item)
        return _item_out(item)

    async def delete_item(
        self, workspace_id: UUID, item_id: UUID, actor: CurrentUser
    ) -> None:
        ws = await self._get_owned(workspace_id, UUID(actor.school_id))
        await self._ensure_member(ws, actor)
        item = next((i for i in ws.items if i.id == item_id), None)
        if item is None:
            raise HTTPException(status_code=404, detail="Workspace question not found.")
        await self.db.delete(item)
        await self.db.commit()

    async def add_comment(
        self, workspace_id: UUID, actor: CurrentUser, payload: WorkspaceCommentCreate
    ) -> WorkspaceCommentOut:
        actor_uid = UUID(actor.user_id)
        ws = await self._get_owned(workspace_id, UUID(actor.school_id))
        await self._ensure_member(ws, actor)
        actor_name = await resolve_actor_name(self.db, actor.user_id)
        comment = WorkspaceComment(
            workspace_id=ws.id,
            school_id=ws.school_id,
            author_id=actor_uid,
            author_name=actor_name,
            body=payload.body.strip(),
        )
        self.db.add(comment)
        await self.db.commit()
        await self.db.refresh(comment)
        return _comment_out(comment)

    async def update_status(
        self, workspace_id: UUID, actor: CurrentUser, status: str
    ) -> WorkspaceDetailOut:
        school_uid = UUID(actor.school_id)
        ws = await self._get_owned(workspace_id, school_uid)
        await self._ensure_member(ws, actor)
        ws.status = status
        if status == "Ready":
            await NotificationRepository(self.db).emit(
                school_id=ws.school_id,
                target_role="HOD",
                title="Shared paper workspace ready",
                detail=f"{ws.title} (Class {ws.class_level} {ws.subject} · Sec {ws.section}) is marked Ready.",
                path=f"/teacher/workspace/{ws.id}",
            )
        await self.db.commit()
        return self._to_detail(await self._get_owned(ws.id, school_uid), UUID(actor.user_id))

    async def delete_workspace(
        self, workspace_id: UUID, actor: CurrentUser
    ) -> None:
        ws = await self._get_owned(workspace_id, UUID(actor.school_id))
        if ws.created_by_id != UUID(actor.user_id) and actor.role != "HOD":
            raise HTTPException(status_code=403, detail="Only the workspace owner or HOD can delete this workspace.")
        await self.db.delete(ws)
        await self.db.commit()
