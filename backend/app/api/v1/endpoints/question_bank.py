from uuid import UUID
import json
from fastapi import APIRouter, Depends, HTTPException, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache, cache_policy as cp
from app.dependencies.auth import CurrentUser, get_current_user, get_tenant_db, require_roles
from app.models.governance import TakedownRequest
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import QuestionOut, TakedownSubmitRequest

router = APIRouter(prefix="/question-bank", tags=["Approved Question Bank"])


@router.get("", response_model=list[QuestionOut])
async def browse_approved_bank(
    request: Request,
    board: str | None = None,
    class_level: int | None = None,
    subject: str | None = None,
    chapter: str | None = None,
    difficulty: str | None = None,
    school_id: UUID | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
):
    caller_school_id = UUID(current_user.school_id)
    gov = GovernanceRepository(db)
    foreign = school_id is not None and school_id != caller_school_id

    params = {
        "board": board, "class_level": class_level, "subject": subject, "chapter": chapter,
        "difficulty": difficulty, "school": str(school_id) if school_id else None,
        "student": current_user.role == "Student",
    }
    data_key = cache.make_key(current_user.school_id, cp.BANK, params)
    grants_key = cache.make_key(current_user.school_id, cp.GRANTS_TARGET)

    if foreign:
        allowed_school_ids = [school_id]
    else:
        # One Valkey round trip answers a hit: the entry and the grants it was built from.
        # Grant changes clear both, so reading the entry first never serves a revoked grant.
        cached_body, cached_grants = await cache.get_many([data_key, grants_key])
        if cached_body is not None:
            cache.stats["hit"] += 1
            return cache.respond(request, cached_body, "HIT")

        async def load_grants() -> list[str]:
            grants = await gov.list_active_grants_for_target(current_user.school_id)
            return [g.source_school for g in grants]

        if cached_grants is None:
            cached_grants, _ = await cache.fetch(
                grants_key, cp.ttl(cp.GRANTS_TARGET), [(current_user.school_id, cp.GRANTS_TARGET)], load_grants
            )
        allowed_school_ids = [caller_school_id]
        for source in json.loads(cached_grants):
            try:
                src_uuid = UUID(source)
            except ValueError:
                continue
            if src_uuid not in allowed_school_ids:
                allowed_school_ids.append(src_uuid)

    async def load():
        if foreign and not await gov.has_active_grant(
            source_school=str(school_id), target_school=current_user.school_id
        ):
            raise HTTPException(
                status_code=403,
                detail="Cross-school access denied without an active content grant",
            )
        paper_repo = PaperRepository(db)
        questions = await paper_repo.list_approved_questions(
            board=board,
            class_level=class_level,
            subject=subject,
            chapter=chapter,
            difficulty=difficulty,
            school_ids=allowed_school_ids,
        )
        papers = await paper_repo.get_papers_by_ids(list({q.paper_id for q in questions}))
        out = []
        for q in questions:
            item = QuestionOut.model_validate(q)
            paper = papers.get(q.paper_id)
            if paper:
                item = item.model_copy(update={"paper_title": paper.title, "resource_type": paper.resource_type})
            out.append(item)
        if current_user.role == "Student":
            out = [q.model_copy(update={"correct_option": None}) for q in out]
        return out

    # Entries that include another school's questions are short-lived: a grant that expires
    # by date raises no event to clear them.
    shared = len(allowed_school_ids) > 1
    return await cp.serve(
        request,
        current_user.school_id,
        cp.BANK,
        load,
        response_type=list[QuestionOut],
        params=params,
        tags=[(current_user.school_id, cp.BANK)] + [(str(s), cp.BANK) for s in allowed_school_ids],
        ttl=60 if shared else None,
    )


@router.post("/{question_id}/takedown-request")
async def request_takedown(
    question_id: UUID,
    body: TakedownSubmitRequest,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD", "Admin")),
    db: AsyncSession = Depends(get_tenant_db),
):
    question = await PaperRepository(db).get_question(question_id)
    if not question or (
        current_user.role != "Admin"
        and str(question.school_id) != current_user.school_id
    ):
        raise HTTPException(status_code=404, detail="Question not found")
    req = TakedownRequest(
        title=question.stem[:200],
        short_title=f"Q-{str(question_id)[:6]}",
        source_school=str(question.school_id),
        uploader=current_user.user_id,
        reason=body.reason,
        status="Pending",
    )
    db.add(req)
    await db.commit()
    await db.refresh(req)
    await cp.takedowns_changed()
    return req
