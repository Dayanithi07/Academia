from datetime import datetime, timezone
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.ext.asyncio import AsyncSession

from app.dependencies.auth import CurrentUser, get_current_user, get_db
from app.repositories.notification_repo import NotificationRepository

router = APIRouter(prefix="/notifications", tags=["Notifications"])


class NotificationOut(BaseModel):
    id: str
    title: str
    detail: str
    time_ago: str
    path: str
    unread: bool
    created_at: datetime


def _time_ago(ts: datetime) -> str:
    now = datetime.now(timezone.utc)
    if ts.tzinfo is None:
        ts = ts.replace(tzinfo=timezone.utc)
    secs = max(0, int((now - ts).total_seconds()))
    if secs < 60:
        return "just now"
    if secs < 3600:
        return f"{secs // 60}m ago"
    if secs < 86400:
        return f"{secs // 3600}h ago"
    return f"{secs // 86400}d ago"


@router.get("", response_model=list[NotificationOut])
async def list_notifications(
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = await NotificationRepository(db).list_for_user(
        UUID(current_user.user_id), current_user.role, UUID(current_user.school_id)
    )
    return [
        NotificationOut(
            id=str(r.id),
            title=r.title,
            detail=r.detail,
            time_ago=_time_ago(r.created_at),
            path=r.path,
            unread=not r.is_read,
            created_at=r.created_at,
        )
        for r in rows
    ]


@router.post("/read-all")
async def mark_all_notifications_read(
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    updated = await NotificationRepository(db).mark_all_read(
        UUID(current_user.user_id), current_user.role, UUID(current_user.school_id)
    )
    return {"marked_read": updated}


@router.patch("/{notification_id}/read", response_model=NotificationOut)
async def mark_notification_read(
    notification_id: UUID,
    current_user: CurrentUser = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    r = await NotificationRepository(db).mark_one_read(
        notification_id,
        UUID(current_user.user_id),
        current_user.role,
        UUID(current_user.school_id),
    )
    if not r:
        raise HTTPException(status_code=404, detail="Notification not found")
    return NotificationOut(
        id=str(r.id),
        title=r.title,
        detail=r.detail,
        time_ago=_time_ago(r.created_at),
        path=r.path,
        unread=not r.is_read,
        created_at=r.created_at,
    )
