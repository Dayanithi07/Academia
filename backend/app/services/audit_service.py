from datetime import datetime, timezone
from uuid import UUID
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.exam import AuditLog
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.user_repo import UserRepository


async def resolve_actor_name(db: AsyncSession, user_id: str) -> str:
    """Resolve human-readable actor name from user_id, falling back to user_id."""
    if db is None:
        return user_id
    try:
        user = await UserRepository(db).get_by_id(UUID(user_id))
        if user and getattr(user, "name", None):
            return user.name
    except (ValueError, Exception):
        pass
    return user_id


class AuditService:
    def __init__(self, db: AsyncSession) -> None:
        self.repo = GovernanceRepository(db)

    async def record(
        self,
        *,
        actor: str,
        actor_role: str,
        school: str,
        action: str,
        target_resource: str,
        ip_address: str = "127.0.0.1",
        http_status: int = 200,
        is_error: bool = False,
    ) -> AuditLog:
        now = datetime.now(timezone.utc)
        entry = AuditLog(
            timestamp=now,
            date=now.date(),
            actor=actor,
            actor_role=actor_role,
            school=school,
            action=action,
            target_resource=target_resource,
            ip_address=ip_address,
            http_status=str(http_status),
            is_error=is_error,
        )
        return await self.repo.append_audit(entry)
