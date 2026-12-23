from uuid import UUID
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.school import School


class SchoolRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def count(self) -> int:
        res = await self.db.execute(select(func.count()).select_from(School))
        return int(res.scalar_one())

    async def list_all(self) -> list[School]:
        res = await self.db.execute(select(School).order_by(School.created_at.desc()))
        return list(res.scalars().all())

    async def get_by_id(self, school_id: UUID) -> School | None:
        res = await self.db.execute(select(School).where(School.id == school_id))
        return res.scalar_one_or_none()

    async def get_by_code(self, code: str) -> School | None:
        res = await self.db.execute(
            select(School).where(func.lower(School.code) == code.strip().lower())
        )
        return res.scalar_one_or_none()

    async def get_by_name(self, name: str) -> School | None:
        res = await self.db.execute(
            select(School).where(func.lower(School.name) == name.strip().lower())
        )
        return res.scalar_one_or_none()

    async def create(self, school: School) -> School:
        self.db.add(school)
        await self.db.commit()
        await self.db.refresh(school)
        return school

    async def save(self, school: School) -> School:
        await self.db.commit()
        await self.db.refresh(school)
        return school
