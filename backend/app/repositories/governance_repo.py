from uuid import UUID
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.exam import AuditLog
from app.models.governance import ContentGrant, TakedownRequest


class GovernanceRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_grants(self) -> list[ContentGrant]:
        res = await self.db.execute(
            select(ContentGrant).order_by(ContentGrant.created_at.desc())
        )
        return list(res.scalars().all())

    async def create_grant(self, grant: ContentGrant) -> ContentGrant:
        self.db.add(grant)
        await self.db.commit()
        await self.db.refresh(grant)
        return grant

    async def revoke_grant(self, grant_id: UUID) -> ContentGrant | None:
        res = await self.db.execute(
            select(ContentGrant).where(ContentGrant.id == grant_id)
        )
        grant = res.scalar_one_or_none()
        if grant:
            grant.active = False
            await self.db.commit()
            await self.db.refresh(grant)
        return grant

    async def list_takedowns(self) -> list[TakedownRequest]:
        res = await self.db.execute(
            select(TakedownRequest).order_by(TakedownRequest.reported_at.desc())
        )
        return list(res.scalars().all())

    async def resolve_takedown(
        self, takedown_id: UUID, decision: str
    ) -> TakedownRequest | None:
        res = await self.db.execute(
            select(TakedownRequest).where(TakedownRequest.id == takedown_id)
        )
        req = res.scalar_one_or_none()
        if req:
            req.status = decision
            await self.db.commit()
            await self.db.refresh(req)
        return req

    async def list_audit_logs(
        self,
        school: str | None = None,
        actor_role: str | None = None,
        action: str | None = None,
    ) -> list[AuditLog]:
        stmt = select(AuditLog)
        if school:
            stmt = stmt.where(AuditLog.school == school)
        if actor_role:
            stmt = stmt.where(AuditLog.actor_role == actor_role)
        if action:
            stmt = stmt.where(AuditLog.action == action)
        res = await self.db.execute(stmt.order_by(AuditLog.created_at.desc()))
        return list(res.scalars().all())

    async def append_audit(self, log: AuditLog) -> AuditLog:
        self.db.add(log)
        await self.db.commit()
        await self.db.refresh(log)
        return log
