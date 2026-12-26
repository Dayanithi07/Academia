from uuid import UUID
import json
from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache, cache_policy as cp
from app.dependencies.auth import CurrentUser, get_current_user, get_tenant_db, require_roles
from app.models.governance import TakedownRequest
from app.models.question_bank import Paper
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import PaperOut, QuestionImportanceUpdate, QuestionOut, TakedownSubmitRequest
from app.services.audit_service import AuditService, resolve_actor_name

router = APIRouter(prefix="/question-bank", tags=["Approved Question Bank"])


def filter_by_topics(questions: list, topics: list[str] | None) -> list:
    """Case-insensitive exact match on topic; no topics means no filtering."""
    wanted = {t.strip().lower() for t in (topics or []) if t and t.strip()}
    if not wanted:
        return questions
    return [q for q in questions if (q.topic or "").strip().lower() in wanted]


IMPORTANT_PAPER_TYPE = "Important Questions"
PYQ_PAPER_TYPE = "Previous Year Paper"
_PRIORITY_RANK = {"High": 0, "Medium": 1, "Low": 2}


def is_important_question(question, paper) -> bool:
    """Flagged on the question itself, or it belongs to an 'Important Questions' paper."""
    return bool(getattr(question, "is_important", False)) or (
        paper is not None and paper.resource_type == IMPORTANT_PAPER_TYPE
    )


def priority_rank(importance: str | None) -> int:
    """High < Medium < Low < unset, so ascending sort puts the most important first."""
    return _PRIORITY_RANK.get(importance or "", 3)


def question_out(question, paper) -> QuestionOut:
    item = QuestionOut.model_validate(question)
    if paper:
        item = item.model_copy(update={
            "paper_title": paper.title,
            "resource_type": paper.resource_type,
            "paper_year": paper.year or None,
            "is_pyq": paper.resource_type == PYQ_PAPER_TYPE,
            "is_important": is_important_question(question, paper),
        })
    return item


def merge_granted_schools(caller_school_id: UUID, grants_json: str) -> list[UUID]:
    allowed = [caller_school_id]
    for source in json.loads(grants_json):
        try:
            src_uuid = UUID(source)
        except ValueError:
            continue
        if src_uuid not in allowed:
            allowed.append(src_uuid)
    return allowed


async def load_allowed_school_ids(current_user: CurrentUser, gov: GovernanceRepository) -> list[UUID]:
    """The caller's school plus every school with an active content grant to it (cached)."""
    grants_key = cache.make_key(current_user.school_id, cp.GRANTS_TARGET)

    async def load_grants() -> list[str]:
        grants = await gov.list_active_grants_for_target(current_user.school_id)
        return [g.source_school for g in grants]

    grants_json, _ = await cache.fetch(
        grants_key, cp.ttl(cp.GRANTS_TARGET), [(current_user.school_id, cp.GRANTS_TARGET)], load_grants
    )
    return merge_granted_schools(UUID(current_user.school_id), grants_json)


@router.get("", response_model=list[QuestionOut])
async def browse_approved_bank(
    request: Request,
    board: str | None = None,
    class_level: int | None = None,
    subject: str | None = None,
    chapter: str | None = None,
    difficulty: str | None = None,
    topic: list[str] | None = Query(default=None),
    important: bool | None = None,
    school_id: UUID | None = None,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
):
    caller_school_id = UUID(current_user.school_id)
    gov = GovernanceRepository(db)
    foreign = school_id is not None and school_id != caller_school_id

    params = {
        "board": board, "class_level": class_level, "subject": subject, "chapter": chapter,
        "difficulty": difficulty,
        "topic": sorted({t.strip().lower() for t in topic if t.strip()}) if topic else None,
        "important": important,
        "school": str(school_id) if school_id else None,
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

        if cached_grants is None:
            allowed_school_ids = await load_allowed_school_ids(current_user, gov)
        else:
            allowed_school_ids = merge_granted_schools(caller_school_id, cached_grants)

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
        questions = filter_by_topics(questions, topic)
        papers = await paper_repo.get_papers_by_ids(list({q.paper_id for q in questions}))
        if important:
            questions = [q for q in questions if is_important_question(q, papers.get(q.paper_id))]
            questions.sort(key=lambda q: priority_rank(q.importance if q.is_important else None))  # stable
        out = [question_out(q, papers.get(q.paper_id)) for q in questions]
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


@router.patch("/{question_id}/importance", response_model=QuestionOut)
async def set_question_importance(
    question_id: UUID,
    body: QuestionImportanceUpdate,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Mark/unmark a question as important. Metadata only: no versioning or re-approval."""
    school_id = UUID(current_user.school_id)
    repo = PaperRepository(db)
    question = await repo.get_question(question_id, school_id=school_id)
    if not question or question.school_id != school_id:
        raise HTTPException(status_code=404, detail="Question not found")
    question.is_important = body.is_important
    question.importance = (body.importance or "Medium") if body.is_important else None
    await repo.save_question(question)  # commits and invalidates paper caches
    await cp.bank_changed(school_id)
    await AuditService(db).record(
        actor=await resolve_actor_name(db, current_user.user_id),
        actor_role=current_user.role,
        school=current_user.school_id,
        action="question.importance",
        target_resource=str(question_id),
    )
    paper = (await repo.get_papers_by_ids([question.paper_id])).get(question.paper_id)
    return question_out(question, paper)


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


RESOURCE_TYPES = ("Sample Question Paper", "Study Material")


@router.get("/resources", response_model=list[PaperOut])
async def list_approved_resources(
    class_level: int | None = None,
    subject: str | None = None,
    chapter: str | None = None,
    resource_type: str | None = None,
    current_user: CurrentUser = Depends(require_roles("Student", "Teacher", "HOD", "Admin")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Approved Sample Question Papers & Study Materials visible to the caller's school + active grants."""
    gov = GovernanceRepository(db)
    allowed_schools = await load_allowed_school_ids(current_user, gov)
    stmt = (
        select(Paper)
        .where(
            Paper.status == "Approved",
            Paper.school_id.in_(allowed_schools),
            Paper.resource_type.in_(RESOURCE_TYPES),
        )
        .order_by(Paper.created_at.desc())
    )
    if class_level is not None:
        stmt = stmt.where(Paper.class_level == class_level)
    if subject:
        stmt = stmt.where(Paper.subject == subject)
    if chapter:
        stmt = stmt.where(Paper.chapter == chapter)
    if resource_type:
        stmt = stmt.where(Paper.resource_type == resource_type)
    papers = list((await db.execute(stmt)).scalars())
    return [PaperOut.model_validate(p) for p in papers]
