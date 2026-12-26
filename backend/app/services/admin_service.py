import csv
import io
import secrets
from uuid import UUID
from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy
from app.core.security import hash_password
from app.dependencies.auth import invalidate_user_cache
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
    normalize_role,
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
        code = data.code.strip()
        if await self.schools.get_by_code(code):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"School with code '{code}' already exists",
            )
        school = School(
            name=data.name.strip(),
            code=code,
            board=data.board,
            classes=data.classes,
            status=data.status,
        )
        created = await self.schools.create(school)
        await cache_policy.schools_changed()
        return created

    async def update_school(self, school_id: UUID, data: SchoolUpdate) -> School:
        school = await self.schools.get_by_id(school_id)
        if not school:
            raise HTTPException(status_code=404, detail="School not found")
        if data.code is not None:
            new_code = data.code.strip()
            if new_code.lower() != school.code.lower():
                existing = await self.schools.get_by_code(new_code)
                if existing and existing.id != school.id:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"School with code '{new_code}' already exists",
                    )
            school.code = new_code
        if data.name is not None:
            school.name = data.name.strip()
        if data.board is not None:
            school.board = data.board
        if data.classes is not None:
            school.classes = data.classes
        if data.status is not None:
            school.status = data.status
        saved = await self.schools.save(school)
        await cache_policy.schools_changed()
        return saved

    async def create_user(self, data: UserCreate) -> User:
        if await self.users.count() >= MAX_USERS_CAP:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Maximum of {MAX_USERS_CAP} users reached",
            )
        email = data.email.lower()
        if await self.users.get_by_email(email):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A user with this email already exists",
            )
        school = await self.schools.get_by_id(data.school_id)
        if not school:
            raise HTTPException(status_code=404, detail="Assigned school not found")
        user = User(
            name=data.name.strip(),
            email=email,
            school_id=data.school_id,
            school_name=school.name,
            role=data.role,
            class_level=data.class_level,
            section=data.section.strip() if data.section and data.section.strip() else None,
            subject=data.subject.strip() if data.subject and data.subject.strip() else None,
            password_hash=hash_password(data.password),
        )
        created = await self.users.create(user)
        await cache_policy.users_changed()
        return created

    async def update_user(self, user_id: UUID, data: UserUpdate) -> User:
        user = await self.users.get_by_id(user_id)
        if not user:
            raise HTTPException(status_code=404, detail="User not found")
        if data.name is not None:
            user.name = data.name.strip()
        if data.email is not None:
            new_email = data.email.lower()
            if new_email != user.email.lower():
                existing = await self.users.get_by_email(new_email)
                if existing and existing.id != user.id:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="A user with this email already exists",
                    )
            user.email = new_email
        if data.school_id is not None:
            school = await self.schools.get_by_id(data.school_id)
            if not school:
                raise HTTPException(status_code=404, detail="Assigned school not found")
            user.school_id = data.school_id
            user.school_name = school.name
        if data.role is not None:
            user.role = data.role
        if data.class_level is not None:
            user.class_level = data.class_level
        if data.section is not None:
            user.section = data.section.strip() or None
        if data.subject is not None:
            user.subject = data.subject.strip() or None
        if data.status is not None:
            user.status = data.status
        saved = await self.users.save(user)
        invalidate_user_cache(str(user.id))
        await cache_policy.users_changed()
        return saved

    async def bulk_import_users(self, csv_text: str) -> int:
        """Validate every row first, then insert: a bad row rejects the whole file."""
        if not csv_text.strip():
            return 0
        reader = csv.DictReader(io.StringIO(csv_text.strip()))
        pending: list[User] = []
        seen: set[str] = set()
        room = MAX_USERS_CAP - await self.users.count()
        for raw_row in reader:
            if len(pending) >= room:
                break
            row = {k.strip().lower(): (v or "").strip() for k, v in raw_row.items() if k}
            name = row.get("name", "")
            email = row.get("email", "").lower()
            if not name or not email or email in seen:
                continue
            if await self.users.get_by_email(email):
                continue

            school = None
            if row.get("school_id"):
                try:
                    school = await self.schools.get_by_id(UUID(row["school_id"]))
                except ValueError:
                    school = None
            elif row.get("school"):
                school = await self.schools.get_by_name(row["school"])

            if not school:
                continue

            role = normalize_role(row.get("role") or "Student")
            if role not in ("Admin", "HOD", "Teacher", "Student"):
                role = "Student"

            raw_password = row.get("password")
            if raw_password:
                if len(raw_password) < 8:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"Password for {email} must be at least 8 characters",
                    )
            else:
                raw_password = secrets.token_urlsafe(16)

            seen.add(email)
            pending.append(User(
                name=name,
                email=email,
                school_id=school.id,
                school_name=school.name,
                role=role,
                password_hash=hash_password(raw_password),
            ))
        for user in pending:  # nothing above can raise now
            await self.users.create(user)
        if pending:
            await cache_policy.users_changed()
        return len(pending)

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
