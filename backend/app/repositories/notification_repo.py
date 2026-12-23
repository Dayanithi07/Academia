from uuid import UUID
from sqlalchemy import and_, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification


class NotificationRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    def _audience_filter(self, user_id: UUID, role: str, school_id: UUID):
        target_match = or_(
            Notification.target_user_id == user_id,
            and_(
                Notification.target_user_id.is_(None),
                Notification.target_role == role,
            ),
        )
        if role == "Admin":
            return target_match
        return and_(Notification.school_id == school_id, target_match)

    async def list_for_user(
        self, user_id: UUID, role: str, school_id: UUID, limit: int = 25
    ) -> list[Notification]:
        res = await self.db.execute(
            select(Notification)
            .where(self._audience_filter(user_id, role, school_id))
            .order_by(Notification.created_at.desc())
            .limit(limit)
        )
        return list(res.scalars().all())

    async def mark_all_read(self, user_id: UUID, role: str, school_id: UUID) -> int:
        res = await self.db.execute(
            update(Notification)
            .where(
                self._audience_filter(user_id, role, school_id),
                Notification.is_read.is_(False),
            )
            .values(is_read=True)
        )
        await self.db.commit()
        return int(res.rowcount or 0)

    async def mark_one_read(
        self, notification_id: UUID, user_id: UUID, role: str, school_id: UUID
    ) -> Notification | None:
        res = await self.db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                self._audience_filter(user_id, role, school_id),
            )
        )
        notif = res.scalar_one_or_none()
        if not notif:
            return None
        notif.is_read = True
        await self.db.commit()
        await self.db.refresh(notif)
        return notif

    async def emit(
        self,
        *,
        school_id: UUID,
        title: str,
        detail: str,
        path: str = "/",
        target_role: str | None = None,
        target_user_id: UUID | None = None,
    ) -> Notification:
        notif = Notification(
            school_id=school_id,
            target_role=target_role,
            target_user_id=target_user_id,
            title=title[:255],
            detail=detail,
            path=path[:255],
        )
        self.db.add(notif)
        await self.db.commit()
        await self.db.refresh(notif)
        return notif
