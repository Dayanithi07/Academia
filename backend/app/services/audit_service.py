from datetime import datetime, timezone
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.exam import AuditLog
from app.repositories.governance_repo import GovernanceRepository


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
            timestamp=now.strftime("%H:%M:%S"),
            date=now.strftime("%Y-%m-%d"),
            actor=actor,
            actor_role=actor_role,
            school=school,
            action=action,
            target_resource=target_resource,
            ip_address=ip_address,
            http_status=http_status,
            is_error=is_error,
        )
        return await self.repo.append_audit(entry)
