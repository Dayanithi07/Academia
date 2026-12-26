from datetime import datetime, timedelta, timezone
from uuid import UUID
from fastapi import APIRouter, Depends, File, Form, HTTPException, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.pagination import Page, page_params, serve_paged
from app.core import cache_policy as cp
from app.dependencies.auth import CurrentUser, get_tenant_db, require_roles
from app.models.question_bank import Paper, Question
from app.repositories.notification_repo import NotificationRepository
from app.repositories.paper_repo import PaperRepository
from app.schemas.paper import (
    DuplicateOut,
    DuplicateSideOut,
    PaperOut,
    PaperRename,
    QuestionCreate,
    QuestionOut,
    QuestionUpdate,
    QuestionVersionOut,
    TeacherDuplicateResponseRequest,
)
from app.services.audit_service import AuditService, resolve_actor_name
from app.services.classification import place_question
from app.services.extraction import ExtractionError, extract_questions
from app.services.paper_service import PaperService
from app.services.storage_r2 import MAX_UPLOAD_BYTES, upload_to_r2, validate_file_signature_and_size
from app.services.syllabus_service import get_school_syllabus

router = APIRouter(
    prefix="/teacher",
    tags=["Teacher Papers"],
    dependencies=[Depends(require_roles("Teacher", "HOD"))],
)


@router.post("/papers/upload", response_model=PaperOut)
async def upload_paper(
    file: UploadFile = File(...),
    title: str = Form(...),
    board: str = Form(...),
    class_level: int = Form(...),
    subject: str = Form(...),
    chapter: str = Form(...),
    topic: str | None = Form(default=None),
    resource_type: str = Form(default="Previous Year Paper"),
    year: str = Form(default="2025"),
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    if board not in ("CBSE", "ICSE") or class_level not in (10, 12):
        raise HTTPException(status_code=422, detail="Board must be CBSE or ICSE and class 10 or 12")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    mime = validate_file_signature_and_size(content)  # PDF, PNG or JPG (scans are OCR'd)
    rt_lower = resource_type.strip().lower()
    is_study_material = rt_lower in ("study material", "study_material")
    is_sample_paper = rt_lower in ("sample question paper", "sample paper", "sample_paper")

    found: list[dict] = []
    if not is_study_material:
        try:
            found = await run_in_threadpool(extract_questions, content, mime)
        except ExtractionError as exc:
            if not is_sample_paper:
                raise HTTPException(status_code=422, detail=str(exc)) from exc
        except Exception as exc:
            if not is_sample_paper:
                raise HTTPException(status_code=422, detail="Could not read this file") from exc
        if not found and not is_sample_paper:
            raise HTTPException(
                status_code=422,
                detail="No numbered questions were found in this file. Check that the questions are numbered (1., 2., ...).",
            )
    # Predict chapter/topic inside the teacher's board/class/subject; weak predictions keep the form values.
    school_syllabus = await get_school_syllabus(db, UUID(current_user.school_id))
    placements = (
        await run_in_threadpool(
            lambda: [
                place_question(
                    item["stem"],
                    board=board,
                    class_level=class_level,
                    subject=subject,
                    form_chapter=chapter,
                    form_topic=topic or chapter,
                    extracted_chapter=item.get("chapter"),
                    extraction_confidence=item["confidence"],
                    syllabus=school_syllabus,
                )
                for item in found
            ]
        )
        if found
        else []
    )

    r2_key = await run_in_threadpool(
        upload_to_r2, content, file.filename or "paper.pdf", current_user.school_id
    )
    paper = Paper(
        school_id=UUID(current_user.school_id),
        uploaded_by_id=UUID(current_user.user_id),
        title=title,
        board=board,
        class_level=class_level,
        subject=subject,
        chapter=chapter,
        topic=topic,
        resource_type=resource_type,
        year=year,
        r2_key=r2_key,
        file_size_bytes=len(content),
        status="Draft",
    )
    repo = PaperRepository(db)
    created = await repo.create_paper(paper)
    # Distinct timestamps keep the questions in the order they appear on the paper.
    start = datetime.now(timezone.utc)
    for position, (item, placed) in enumerate(zip(found, placements)):
        raw_page = item.get("source_page") if item.get("source_page") is not None else item.get("page")
        source_page = int(raw_page) if isinstance(raw_page, int) and raw_page > 0 else None
        db.add(Question(
            created_at=start + timedelta(microseconds=position),
            paper_id=created.id,
            school_id=created.school_id,
            stem=item["stem"],
            board=board,
            class_level=class_level,
            subject=subject,
            chapter=placed.chapter,
            topic=placed.topic,
            marks=item["marks"],
            difficulty=item.get("difficulty") or "Medium",
            confidence=placed.confidence,
            status="Draft",
            options=item["options"],
            correct_option=item["correct_option"],
            source_page=source_page,
        ))
    await db.commit()
    await db.refresh(created)
    # Pre-compute duplicate flags silently at upload time (hidden from teacher until HOD sends for review).
    await PaperService(db)._flag_text_duplicates(created.id, created.school_id)
    await db.commit()
    await cp.papers_changed(created.school_id)
    return created


async def own_paper(paper_id: UUID, user: CurrentUser, db: AsyncSession, editing: bool = False) -> Paper:
    paper = await PaperRepository(db).get_paper(paper_id)
    if not paper or str(paper.school_id) != user.school_id:
        raise HTTPException(status_code=404, detail="Paper not found")
    if editing and paper.status not in ("Draft", "Rejected"):
        raise HTTPException(status_code=409, detail=f"A {paper.status} paper cannot be changed")
    return paper


@router.get("/papers", response_model=list[PaperOut])
async def list_my_papers(
    request: Request,
    page: Page = Depends(page_params),
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)

    async def load():
        repo = PaperRepository(db)
        papers = await repo.list_papers(school_id=school_id, limit=page.limit, offset=page.offset)
        counts = await repo.count_questions_by_paper(school_id, [p.id for p in papers])
        return [
            PaperOut.model_validate(p).model_copy(update={"question_count": counts.get(p.id, 0)})
            for p in papers
        ]

    async def count():
        return await PaperRepository(db).count_papers(school_id=school_id)

    return await serve_paged(
        request, current_user.school_id, cp.PAPERS, load, count, page,
        response_type=list[PaperOut], params={"v": "mine"},
    )


@router.get("/papers/{paper_id}/questions", response_model=list[QuestionOut])
async def get_paper_questions(
    paper_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    await own_paper(paper_id, current_user, db)
    questions = await PaperRepository(db).list_paper_questions(
        paper_id, school_id=UUID(current_user.school_id)
    )
    return sorted(questions, key=lambda q: (q.created_at, str(q.id)))


@router.patch("/papers/{paper_id}", response_model=PaperOut)
async def rename_paper(
    paper_id: UUID,
    body: PaperRename,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    paper = await own_paper(paper_id, current_user, db, editing=True)
    paper.title = body.title.strip()
    return await PaperRepository(db).save_paper(paper)


@router.delete("/papers/{paper_id}")
async def delete_draft_paper(
    paper_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Delete an unsubmitted paper with its questions and duplicate flags (Draft or Rejected only)."""
    paper = await own_paper(paper_id, current_user, db)
    if paper.status not in ("Draft", "Rejected"):
        raise HTTPException(
            status_code=409,
            detail=f"A {paper.status} paper cannot be deleted; only Draft or Rejected papers can",
        )
    title = paper.title
    await PaperRepository(db).delete_paper(paper_id, UUID(current_user.school_id))
    await AuditService(db).record(
        actor=await resolve_actor_name(db, current_user.user_id),
        actor_role=current_user.role,
        school=current_user.school_id,
        action="paper.delete",
        target_resource=f"{title} ({paper_id})",
    )
    return {"deleted": True, "paper_id": str(paper_id)}


@router.get("/papers/{paper_id}/duplicate-checks", response_model=list[DuplicateOut])
async def list_teacher_duplicate_checks(
    paper_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Returns duplicates on this paper that the HOD explicitly sent to the teacher for review."""
    await own_paper(paper_id, current_user, db)
    school_id = UUID(current_user.school_id)
    repo = PaperRepository(db)
    paper_qs = await repo.list_paper_questions(paper_id, school_id=school_id)
    q_ids = {q.id for q in paper_qs}
    if not q_ids:
        return []
    flags = [
        f
        for f in await repo.list_duplicates(school_id)
        if f.resolution == "TeacherReview" and f.candidate_question_id in q_ids
    ]
    if not flags:
        return []
    questions = await repo.get_questions(
        list({i for f in flags for i in (f.source_question_id, f.candidate_question_id)}),
        school_id=school_id,
    )

    def side(qid: UUID):
        q = questions.get(qid)
        return DuplicateSideOut.model_validate(q, from_attributes=True) if q else None

    return [
        DuplicateOut(
            id=f.id,
            similarity_score=f.similarity_score,
            resolution=f.resolution,
            hod_note=f.hod_note,
            teacher_note=f.teacher_note,
            source=side(f.source_question_id),
            candidate=side(f.candidate_question_id),
        )
        for f in flags
    ]


@router.post("/duplicates/{flag_id}/respond")
async def respond_to_duplicate_check(
    flag_id: UUID,
    body: TeacherDuplicateResponseRequest,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)
    flag, _cand, paper = await PaperService(db).respond_to_duplicate(
        flag_id, school_id, body.action, body.note
    )
    await NotificationRepository(db).emit(
        school_id=school_id,
        target_role="HOD",
        title="Duplicate Check Responded",
        detail=(
            f"Teacher removed a duplicate question from '{paper.title}'."
            if body.action == "remove" and paper
            else f"Teacher kept a flagged question with note on '{paper.title if paper else 'Paper'}'."
        ),
        path="/hod/duplicates",
    )
    return {
        "id": str(flag.id),
        "resolution": flag.resolution,
        "teacher_note": flag.teacher_note,
    }


@router.patch("/questions/{question_id}", response_model=QuestionOut)
async def update_extracted_question(
    question_id: UUID,
    body: QuestionUpdate,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)
    question = await PaperRepository(db).get_question(question_id, school_id=school_id)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    paper = await own_paper(question.paper_id, current_user, db, editing=False)
    if paper.status not in ("Draft", "Rejected", "Submitted", "Approved"):
        raise HTTPException(
            status_code=409,
            detail=f"A {paper.status} paper cannot be changed",
        )
    return await PaperService(db).update_question(
        question_id,
        body,
        school_id=school_id,
        editor_id=UUID(current_user.user_id),
    )


@router.get("/questions/{question_id}/versions", response_model=list[QuestionVersionOut])
async def list_question_versions(
    question_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)
    repo = PaperRepository(db)
    question = await repo.get_question(question_id, school_id=school_id)
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    return await repo.list_question_versions(question_id, school_id=school_id)


@router.delete("/questions/{question_id}")
async def remove_extracted_question(
    question_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    question = await PaperRepository(db).get_question(
        question_id, school_id=UUID(current_user.school_id)
    )
    if not question:
        raise HTTPException(status_code=404, detail="Question not found")
    await own_paper(question.paper_id, current_user, db, editing=False)
    if question.status == "Approved":
        raise HTTPException(status_code=409, detail="Approved questions cannot be deleted")
    await db.delete(question)
    await db.commit()
    await cp.papers_changed(question.school_id)
    return {"removed": str(question_id)}


@router.post("/papers/{paper_id}/questions", response_model=QuestionOut)
async def add_missing_question(
    paper_id: UUID,
    body: QuestionCreate,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    paper = await own_paper(paper_id, current_user, db, editing=False)
    if paper.status not in ("Draft", "Rejected", "Submitted"):
        raise HTTPException(status_code=409, detail=f"A {paper.status} paper cannot add new questions")
    return await PaperService(db).add_question(
        paper_id, UUID(current_user.school_id), body
    )


@router.post("/papers/{paper_id}/submit", response_model=PaperOut)
async def submit_paper_to_hod(
    paper_id: UUID,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)
    paper = await own_paper(paper_id, current_user, db, editing=False)
    if paper.status not in ("Draft", "Rejected", "Submitted"):
        raise HTTPException(status_code=409, detail=f"A {paper.status} paper cannot add new questions")
    questions = await PaperRepository(db).list_paper_questions(paper_id, school_id=school_id)
    ordered = sorted(questions, key=lambda q: (q.created_at, str(q.id)))
    missing = [str(n) for n, q in enumerate(ordered, 1) if q.options and q.correct_option is None]
    if missing:
        raise HTTPException(
            status_code=409,
            detail=f"Set the correct answer for {len(missing)} question(s) first: question {', '.join(missing)}",
        )
    submitted = await PaperService(db).submit_paper(paper_id, school_id=school_id)
    await NotificationRepository(db).emit(
        school_id=school_id,
        target_role="HOD",
        title="New Paper Submitted",
        detail=f"'{submitted.title}' was submitted for HOD review.",
        path=f"/hod/papers/{submitted.id}/review",
    )
    return submitted
