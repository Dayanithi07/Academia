"""Syllabus tree (base CBSE + HOD school-framed chapters/topics) and HOD syllabus endpoints."""

import hashlib
import json
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import CurrentUser, get_current_user, get_tenant_db, require_roles
from app.models.syllabus import SchoolSyllabusEntry
from app.schemas.common import ClassLevel
from app.services.audit_service import AuditService
from app.services.syllabus_service import get_school_syllabus, list_school_syllabus_entries

router = APIRouter(prefix="/syllabus", tags=["Syllabus"])
hod_router = APIRouter(
    prefix="/hod/syllabus",
    tags=["HOD Syllabus"],
    dependencies=[Depends(require_roles("HOD", "Admin"))],
)


class SyllabusEntryIn(BaseModel):
    board: str = Field(default="CBSE", min_length=2, max_length=64)
    class_level: ClassLevel
    subject: str = Field(..., min_length=2, max_length=100)
    chapter: str = Field(..., min_length=2, max_length=255)
    topic: str = Field(..., min_length=2, max_length=255)
    description: str = Field(default="", max_length=1000)
    keywords: list[str] = Field(default_factory=list, max_length=30)


def _serialize_entry(row: SchoolSyllabusEntry) -> dict:
    return {
        "id": str(row.id),
        "board": row.board,
        "class_level": row.class_level,
        "subject": row.subject,
        "chapter": row.chapter,
        "topic": row.topic,
        "description": row.description,
        "keywords": list(row.keywords or []),
    }


@router.get("")
async def get_syllabus(
    request: Request,
    _user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_tenant_db),
):
    """Return the school-scoped syllabus tree (base CBSE merged with HOD-framed entries)."""
    syllabus = await get_school_syllabus(db, UUID(_user.school_id))
    body = syllabus.outline()
    etag = '"' + hashlib.sha1(json.dumps(body, sort_keys=True).encode()).hexdigest()[:16] + '"'
    headers = {"ETag": etag, "Cache-Control": "private, max-age=60"}
    if request.headers.get("if-none-match") == etag:
        return Response(status_code=304, headers=headers)
    return JSONResponse(body, headers=headers)


@hod_router.get("")
async def list_hod_syllabus(
    current_user: CurrentUser = Depends(require_roles("HOD", "Admin")),
    db: AsyncSession = Depends(get_tenant_db),
):
    rows = await list_school_syllabus_entries(db, UUID(current_user.school_id))
    return [_serialize_entry(r) for r in rows]


@hod_router.post("", status_code=status.HTTP_201_CREATED)
async def upsert_hod_syllabus_entry(
    body: SyllabusEntryIn,
    current_user: CurrentUser = Depends(require_roles("HOD", "Admin")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)
    board = body.board.strip() or "CBSE"
    subject = body.subject.strip()
    chapter = body.chapter.strip()
    topic = body.topic.strip()
    keywords = [k.strip() for k in body.keywords if k.strip()] or [topic]
    description = body.description.strip() or f"{chapter}: {topic}"

    existing_res = await db.execute(
        select(SchoolSyllabusEntry).where(
            SchoolSyllabusEntry.school_id == school_id,
            SchoolSyllabusEntry.board == board,
            SchoolSyllabusEntry.class_level == body.class_level,
            SchoolSyllabusEntry.subject == subject,
            SchoolSyllabusEntry.chapter == chapter,
            SchoolSyllabusEntry.topic == topic,
        )
    )
    entry = existing_res.scalar_one_or_none()
    if entry is None:
        entry = SchoolSyllabusEntry(
            school_id=school_id,
            board=board,
            class_level=body.class_level,
            subject=subject,
            chapter=chapter,
            topic=topic,
            description=description,
            keywords=keywords,
            created_by=UUID(current_user.user_id),
        )
        db.add(entry)
    else:
        entry.description = description
        entry.keywords = keywords
    await db.commit()
    await db.refresh(entry)
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="syllabus.upsert",
        target_resource=f"{subject} · {chapter} · {topic}",
    )
    return _serialize_entry(entry)


@hod_router.delete("/{entry_id}")
async def delete_hod_syllabus_entry(
    entry_id: UUID,
    current_user: CurrentUser = Depends(require_roles("HOD", "Admin")),
    db: AsyncSession = Depends(get_tenant_db),
):
    school_id = UUID(current_user.school_id)
    row = await db.get(SchoolSyllabusEntry, entry_id)
    if not row or row.school_id != school_id:
        raise HTTPException(status_code=404, detail="Syllabus entry not found")
    target = f"{row.subject} · {row.chapter} · {row.topic}"
    await db.delete(row)
    await db.commit()
    await AuditService(db).record(
        actor=current_user.user_id,
        actor_role=current_user.role,
        school=current_user.school_id,
        action="syllabus.delete",
        target_resource=target,
    )
    return {"deleted": True, "id": str(entry_id)}
