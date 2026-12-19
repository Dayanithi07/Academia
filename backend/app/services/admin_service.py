import csv
import io
from uuid import UUID
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.governance import ContentGrant
from app.models.school import School
from app.models.user import User
from app.repositories.governance_repo import GovernanceRepository
from app.repositories.school_repo import SchoolRepository
from app.repositories.user_repo import UserRepository
from app.schemas.admin import (
    ContentGrantCreate,
    SchoolCreate,
    SchoolUpdate,
    UserCreate,
    UserUpdate,
)

MAX_SCHOOLS_CAP = 5
MAX_USERS_CAP = 1000


class AdminService:
    def __init__(self, db: AsyncSession) -> None:
        self.schools = SchoolRepository(db)
        self.users = UserRepository(db)
        self.gov = GovernanceRepository(db)

    async def create_school(self, data: SchoolCreate) -> School:
        if await self.schools.count() >= MAX_SCHOOLS_CAP:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Maximum of {MAX_SCHOOLS_CAP} schools reached",
            )
        school = School(
            name=data.name,
            code=data.code,
            board=data.board,
            classes=data.classes,
        )
        return await self.schools.create(school)

    async def update_school(self, school_id: UUID, data: SchoolUpdate) -> School:
        school = await self.schools.get_by_id(school_id)
        if not school:
            raise HTTPException(status_code=404, detail="School not found")
        if data.name is not None:
            school.name = data.name
        if data.board is not None:
            school.board = data.board
        if data.classes is not None:
            school.classes = data.classes
        if data.status is not None:
            school.status = data.status
        return await self.schools.save(school)

    async def create_user(self, data: UserCreate) -> User:
        if await self.users.count() >= MAX_USERS_CAP:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Maximum of {MAX_USERS_CAP} users reached",
            )
        school = await self.schools.get_by_id(data.school_id)
        if not school:
            raise HTTPException(status_code=404, detail="Assigned school not found")
        user = User(
            name=data.name,
            email=data.email,
            school_id=data.school_id,
            school_name=school.name,
            role=data.role,
            password_hash=hash_password(data.password),
        )
        return await self.users.create(user)

    async def update_user(self, user_id: UUID, data: UserUpdate) -> User:
        user = await self.users.get_by_id(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if data.name is not None:
            user.name = data.name
        if data.role is not None:
            user.role = data.role
        if data.status is not None:
            user.status = data.status
        return await self.users.save(user)

    async def bulk_import_users(self, csv_text: str) -> int:
        reader = csv.DictReader(io.StringIO(csv_text.strip()))
        imported = 0
        for row in reader:
            if await self.users.count() >= MAX_USERS_CAP:
                break
            school_id = UUID(row["school_id"])
            school = await self.schools.get_by_id(school_id)
            if not school:
                continue
            user = User(
                name=row["name"].strip(),
                email=row["email"].strip(),
                school_id=school_id,
                school_name=school.name,
                role=row.get("role", "Student").strip(),
                password_hash=hash_password(row.get("password", "Academia#2026")),
            )
            await self.users.create(user)
            imported += 1
        return imported

    async def create_grant(
        self, data: ContentGrantCreate, granted_by: str
    ) -> ContentGrant:
        if data.source_school.strip() == data.target_school.strip():
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Source and target schools must be different",
            )
        grant = ContentGrant(
            source_school=data.source_school.strip(),
            target_school=data.target_school.strip(),
            resource_title=data.resource_title.strip(),
            granted_by=granted_by,
            expires_at=data.expires_at,
            active=True,
        )
        return await self.gov.create_grant(grant)
