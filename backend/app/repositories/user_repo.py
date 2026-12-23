from uuid import UUID
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User


class UserRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def count(self) -> int:
        res = await self.db.execute(select(func.count()).select_from(User))
        return int(res.scalar_one())

    async def list_all(self, limit: int = 100, offset: int = 0) -> list[User]:
        res = await self.db.execute(
            select(User).order_by(User.created_at.desc()).offset(offset).limit(limit)
        )
        return list(res.scalars().all())

    async def get_by_id(self, user_id: UUID) -> User | None:
        res = await self.db.execute(select(User).where(User.id == user_id))
        return res.scalar_one_or_none()

    async def get_by_email(self, email: str) -> User | None:
        res = await self.db.execute(
            select(User).where(func.lower(User.email) == email.strip().lower())
        )
        return res.scalar_one_or_none()

    async def create(self, user: User) -> User:
        self.db.add(user)
        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def save(self, user: User) -> User:
        # Refresh inside the transaction: after commit it would take a second pooled
        # connection (ping + BEGIN + SELECT), about three extra round trips.
        await self.db.flush()
        await self.db.refresh(user)
        await self.db.commit()
        return user
