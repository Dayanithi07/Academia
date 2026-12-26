from uuid import UUID
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy as cp
from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.repositories.notification_repo import NotificationRepository
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import (
    DuplicateOut,
    DuplicateResolveRequest,
    DuplicateSideOut,
    HodApproveRequest,
    HodRejectRequest,
    PaperOut,
    QuestionOut,
)
from app.services.audit_service import AuditService, resolve_actor_name
from app.services.paper_service import PaperService

router = APIRouter(
    prefix="/hod",
    tags=["HOD Approval"],
    dependencies=[Depends(require_roles("HOD"))],
)


@router.get("/submissions", response_model=list[PaperOut])
async def list_submissions(
    request: Request,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    async def load():
        return await PaperRepository(db).list_papers(
            status="Submitted", school_id=UUID(current_user.school_id)
        )

    return await cp.serve(
        request, current_user.school_id, cp.PAPERS, load,
        response_type=list[PaperOut], params={"v": "submissions"},
    )


@router.post("/papers/{paper_id}/approve", response_model=PaperOut)
async def approve_paper(
    paper_id: UUID,
    body: HodApproveRequest | None = None,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    visibility = body.visibility if body else "Private"
    paper = await PaperService(db).approve_paper(
        paper_id,
        UUID(current_user.school_id),
        visibility=visibility,
        approver_id=UUID(current_user.user_id),
    )
    actor = await resolve_actor_name(db, current_user.user_id)
    await AuditService(db).record(
        actor=actor,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="hod.approve",
        target_resource=f"{paper.title} ({visibility})",
    )
    await NotificationRepository(db).emit(
        school_id=paper.school_id,
        target_user_id=paper.uploaded_by_id,
        title="Paper Approved",
        detail=f"'{paper.title}' was approved ({visibility}) into the Question Bank.",
        path=f"/teacher/papers/{paper.id}/extract",
    )
    if visibility == "Public":
        await NotificationRepository(db).emit(
            school_id=paper.school_id,
            target_role="Admin",
            title="Public Content Pending Approval",
            detail=f"'{paper.title}' was marked Public by HOD and awaits cross-school approval.",
            path="/admin/content",
        )
    return paper


@router.post("/papers/{paper_id}/reject", response_model=PaperOut)
async def reject_paper(
    paper_id: UUID,
    body: HodRejectRequest,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    paper = await PaperService(db).reject_paper(
        paper_id, body.feedback, UUID(current_user.school_id)
    )
    actor = await resolve_actor_name(db, current_user.user_id)
    await AuditService(db).record(
        actor=actor,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="hod.reject",
        target_resource=paper.title,
    )
    await NotificationRepository(db).emit(
        school_id=paper.school_id,
        target_user_id=paper.uploaded_by_id,
        title="Paper Returned by HOD",
        detail=f"'{paper.title}' needs revision: {body.feedback.strip()}",
        path=f"/teacher/papers/{paper.id}/extract",
    )
    return paper


@router.post("/papers/{paper_id}/accept-unique")
async def accept_unique_paper_questions(
    paper_id: UUID,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    return await PaperService(db).accept_unique_questions(
        paper_id, UUID(current_user.school_id)
    )


@router.get("/duplicates", response_model=list[DuplicateOut])
async def list_duplicates(
    request: Request,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    async def load():
        repo = PaperRepository(db)
        school_id = UUID(current_user.school_id)
        flags = [
            f
            for f in await repo.list_duplicates(school_id)
            if f.resolution != "Removed"
        ]
        questions = await repo.get_questions(
            list({i for f in flags for i in (f.source_question_id, f.candidate_question_id)}),
            school_id=school_id,
        )
        papers = await repo.get_papers_by_ids(
            list({q.paper_id for q in questions.values()})
        )

        def side(question_id: UUID):
            q = questions.get(question_id)
            return DuplicateSideOut.model_validate(q, from_attributes=True) if q else None

        visible = []
        for f in flags:
            cand = questions.get(f.candidate_question_id)
            if not cand:
                continue
            cand_paper = papers.get(cand.paper_id)
            # Only list duplicates once the teacher submits the paper (hide Drafts from HOD Duplicate Review).
            if cand_paper and cand_paper.status == "Draft":
                continue
            visible.append(
                DuplicateOut(
                    id=f.id,
                    similarity_score=f.similarity_score,
                    resolution=f.resolution,
                    hod_note=f.hod_note,
                    teacher_note=f.teacher_note,
                    source=side(f.source_question_id),
                    candidate=side(f.candidate_question_id),
                )
            )
        return visible

    return await cp.serve(
        request, current_user.school_id, cp.DUPLICATES, load, response_type=list[DuplicateOut]
    )


@router.post("/duplicates/{flag_id}/resolve")
async def resolve_duplicate(
    flag_id: UUID,
    body: DuplicateResolveRequest,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    from sqlalchemy import delete as sql_delete
    from app.models.question_bank import QuestionVersion

    school_id = UUID(current_user.school_id)
    repo = PaperRepository(db)
    flag = await repo.resolve_duplicate(
        flag_id, body.resolution, school_id, hod_note=body.note
    )
    if not flag:
        raise HTTPException(status_code=404, detail="Duplicate flag not found")

    if body.resolution == "Variant":
        cand = await repo.get_question(flag.candidate_question_id, school_id=school_id)
        if cand:
            cand.variant_of = flag.source_question_id
            await db.commit()

    if body.resolution == "Removed":
        cand = await repo.get_question(flag.candidate_question_id, school_id=school_id)
        if cand and cand.status != "Approved":
            await db.execute(
                sql_delete(QuestionVersion).where(
                    QuestionVersion.question_id == cand.id,
                    QuestionVersion.school_id == school_id,
                )
            )
            await db.delete(cand)
            await db.commit()
        await cp.papers_changed(school_id)
    elif body.resolution == "TeacherReview":
        cand = await repo.get_question(flag.candidate_question_id, school_id=school_id)
        paper = await repo.get_paper(cand.paper_id, school_id=school_id) if cand else None
        if paper and paper.uploaded_by_id:
            await NotificationRepository(db).emit(
                school_id=school_id,
                target_user_id=paper.uploaded_by_id,
                title="Duplicate Question Check Requested",
                detail=f"HOD flagged a potential duplicate in '{paper.title}' for your review.",
                path=f"/teacher/papers/{paper.id}/extract",
            )
    return {"id": str(flag.id), "resolution": flag.resolution, "hod_note": flag.hod_note}


@router.get("/question-edits", response_model=list[QuestionOut])
async def list_pending_question_edits(
    request: Request,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    async def load():
        return await PaperRepository(db).list_pending_question_edits(UUID(current_user.school_id))

    return await cp.serve(
        request, current_user.school_id, cp.PAPERS, load,
        response_type=list[QuestionOut], params={"v": "edits"},
    )


@router.post("/questions/{question_id}/approve-edit", response_model=QuestionOut)
async def approve_question_edit(
    question_id: UUID,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    q = await PaperService(db).approve_question_edit(
        question_id,
        school_id=UUID(current_user.school_id),
        approver_id=UUID(current_user.user_id),
    )
    actor = await resolve_actor_name(db, current_user.user_id)
    await AuditService(db).record(
        actor=actor,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="hod.approve_edit",
        target_resource=f"Question {q.id} v{q.version}",
    )
    return q


@router.post("/questions/{question_id}/reject-edit", response_model=QuestionOut)
async def reject_question_edit(
    question_id: UUID,
    body: HodRejectRequest,
    current_user: CurrentUser = Depends(require_roles("HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    q = await PaperService(db).reject_question_edit(
        question_id,
        school_id=UUID(current_user.school_id),
        feedback=body.feedback,
    )
    actor = await resolve_actor_name(db, current_user.user_id)
    await AuditService(db).record(
        actor=actor,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="hod.reject_edit",
        target_resource=f"Question {q.id} v{q.version}",
    )
    return q
