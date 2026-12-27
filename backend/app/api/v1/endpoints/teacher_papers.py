import asyncio
from datetime import datetime, timedelta, timezone
import time
from typing import Any, Callable
from uuid import UUID, uuid4
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.responses import JSONResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.pagination import Page, page_params, serve_paged
from app.core import cache_policy as cp
from app.db.database import get_db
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
from app.services.classification import place_questions
from app.services.extraction import ExtractionError, extract_questions
from app.services.paper_service import PaperService
from app.services.storage_r2 import MAX_UPLOAD_BYTES, delete_from_r2, upload_to_r2, validate_file_signature_and_size
from app.services.syllabus_service import get_school_syllabus

router = APIRouter(
    prefix="/teacher",
    tags=["Teacher Papers"],
    dependencies=[Depends(require_roles("Teacher", "HOD"))],
)


_UPLOAD_JOB_TTL_SECONDS = 900.0
_upload_jobs: dict[str, dict[str, Any]] = {}


def _prune_old_upload_jobs() -> None:
    cutoff = time.monotonic() - _UPLOAD_JOB_TTL_SECONDS
    stale = [k for k, v in _upload_jobs.items() if v.get("updated_at", 0) < cutoff]
    for k in stale:
        _upload_jobs.pop(k, None)


def _set_job(job_id: str, **updates: Any) -> None:
    job = _upload_jobs.get(job_id)
    if job is not None:
        job.update(updates)
        job["updated_at"] = time.monotonic()


async def _process_paper_upload(
    *,
    content: bytes,
    mime: str,
    filename: str,
    title: str,
    board: str,
    class_level: int,
    subject: str,
    chapter: str,
    topic: str | None,
    resource_type: str,
    year: str,
    current_user: CurrentUser,
    db: AsyncSession,
    progress_cb: Callable[[int, str], None] | None = None,
) -> Paper:
    rt_lower = resource_type.strip().lower()
    is_study_material = rt_lower in ("study material", "study_material")
    is_sample_paper = rt_lower in ("sample question paper", "sample paper", "sample_paper")

    found: list[dict] = []
    if is_study_material:
        if progress_cb:
            progress_cb(55, "Uploading resource to Backblaze B2 storage...")
        r2_key = await run_in_threadpool(
            upload_to_r2, content, filename, current_user.school_id
        )
    else:
        if progress_cb:
            progress_cb(35, "Uploading to Backblaze B2 & extracting questions in parallel...")
        r2_task = asyncio.create_task(
            run_in_threadpool(upload_to_r2, content, filename, current_user.school_id)
        )
        extract_task = asyncio.create_task(
            run_in_threadpool(extract_questions, content, mime)
        )
        try:
            r2_key, extracted = await asyncio.gather(r2_task, extract_task, return_exceptions=True)
            if isinstance(r2_key, BaseException):
                raise r2_key
            if isinstance(extracted, BaseException):
                if isinstance(extracted, ExtractionError):
                    if not is_sample_paper:
                        await run_in_threadpool(delete_from_r2, r2_key)
                        raise HTTPException(status_code=422, detail=str(extracted)) from extracted
                    found = []
                else:
                    if not is_sample_paper:
                        await run_in_threadpool(delete_from_r2, r2_key)
                        raise HTTPException(status_code=422, detail="Could not read this file") from extracted
                    found = []
            else:
                found = extracted
                if not found and not is_sample_paper:
                    await run_in_threadpool(delete_from_r2, r2_key)
                    raise HTTPException(
                        status_code=422,
                        detail="No numbered questions were found in this file. Check that the questions are numbered (1., 2., ...).",
                    )
        except BaseException:
            if not r2_task.done():
                r2_task.cancel()
            if not extract_task.done():
                extract_task.cancel()
            raise

    if progress_cb:
        progress_cb(65, "Classifying questions against school syllabus...")
    # Predict chapter/topic inside the teacher's board/class/subject; weak predictions keep the form values.
    school_syllabus = await get_school_syllabus(db, UUID(current_user.school_id))
    placements = (
        await run_in_threadpool(
            lambda: place_questions(
                found,
                board=board,
                class_level=class_level,
                subject=subject,
                form_chapter=chapter,
                form_topic=topic or chapter,
                syllabus=school_syllabus,
            )
        )
        if found
        else []
    )

    if progress_cb:
        progress_cb(85, "Saving paper & checking duplicates...")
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
    if hasattr(db, "flush"):
        await db.flush()
    # Pre-compute duplicate flags silently in the same transaction so the Draft appears only after completion.
    await PaperService(db)._flag_text_duplicates(created.id, created.school_id)
    await db.commit()
    await db.refresh(created)
    await cp.papers_changed(created.school_id)
    if progress_cb:
        progress_cb(100, "Upload complete.")
    return created


async def _run_upload_job(
    job_id: str,
    *,
    content: bytes,
    mime: str,
    filename: str,
    title: str,
    board: str,
    class_level: int,
    subject: str,
    chapter: str,
    topic: str | None,
    resource_type: str,
    year: str,
    current_user: CurrentUser,
) -> None:
    try:
        async for job_db in get_db(school_id=current_user.school_id):
            created = await _process_paper_upload(
                content=content,
                mime=mime,
                filename=filename,
                title=title,
                board=board,
                class_level=class_level,
                subject=subject,
                chapter=chapter,
                topic=topic,
                resource_type=resource_type,
                year=year,
                current_user=current_user,
                db=job_db,
                progress_cb=lambda pct, stage: _set_job(job_id, percent=pct, stage=stage),
            )
            paper_payload = PaperOut.model_validate(created).model_dump(mode="json")
            _set_job(
                job_id,
                status="done",
                percent=100,
                stage="Upload complete.",
                paper=paper_payload,
            )
            break
    except HTTPException as exc:
        _set_job(job_id, status="failed", detail=str(exc.detail))
    except Exception:
        _set_job(job_id, status="failed", detail="Paper upload failed unexpectedly. Please try again.")


@router.get("/papers/upload-jobs/{job_id}")
async def get_upload_job_status(
    job_id: str,
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
):
    job = _upload_jobs.get(job_id)
    if not job or job.get("school_id") != current_user.school_id or job.get("user_id") != current_user.user_id:
        raise HTTPException(status_code=404, detail="Upload job not found")
    return {
        "job_id": job_id,
        "status": job["status"],
        "percent": job["percent"],
        "stage": job["stage"],
        "detail": job.get("detail"),
        "paper": job.get("paper"),
    }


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
    async_job: bool = Query(default=False),
    current_user: CurrentUser = Depends(require_roles("Teacher", "HOD")),
    db: AsyncSession = Depends(get_tenant_db),
):
    if board not in ("CBSE", "ICSE") or class_level not in (10, 12):
        raise HTTPException(status_code=422, detail="Board must be CBSE or ICSE and class 10 or 12")
    content = await file.read(MAX_UPLOAD_BYTES + 1)
    mime = validate_file_signature_and_size(content)  # PDF, PNG or JPG (scans are OCR'd)
    filename = file.filename or "paper.pdf"

    if async_job:
        _prune_old_upload_jobs()
        job_id = str(uuid4())
        _upload_jobs[job_id] = {
            "school_id": current_user.school_id,
            "user_id": current_user.user_id,
            "status": "running",
            "percent": 25,
            "stage": "File received. Starting processing...",
            "detail": None,
            "paper": None,
            "updated_at": time.monotonic(),
        }
        asyncio.create_task(
            _run_upload_job(
                job_id,
                content=content,
                mime=mime,
                filename=filename,
                title=title,
                board=board,
                class_level=class_level,
                subject=subject,
                chapter=chapter,
                topic=topic,
                resource_type=resource_type,
                year=year,
                current_user=current_user,
            )
        )
        return JSONResponse(
            status_code=202,
            content={
                "job_id": job_id,
                "status": "running",
                "percent": 25,
                "stage": "File received. Starting processing...",
            },
        )

    return await _process_paper_upload(
        content=content,
        mime=mime,
        filename=filename,
        title=title,
        board=board,
        class_level=class_level,
        subject=subject,
        chapter=chapter,
        topic=topic,
        resource_type=resource_type,
        year=year,
        current_user=current_user,
        db=db,
    )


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
