import time
from uuid import UUID

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.database import get_db
from app.repositories.user_repo import UserRepository
from app.services import session_store

bearer_scheme = HTTPBearer(auto_error=False)
_USER_CACHE_TTL_SECONDS = 60.0
_user_status_cache: dict[str, tuple[str, str, str, float]] = {}


def invalidate_user_cache(user_id: str) -> None:
    """Evict a user's cached status/role so updates take effect immediately."""
    _user_status_cache.pop(user_id, None)


class CurrentUser:
    """Authenticated user context extracted from JWT claims."""

    def __init__(self, user_id: str, role: str, school_id: str) -> None:
        self.user_id = user_id
        self.role = role
        self.school_id = school_id


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: AsyncSession = Depends(get_db),
) -> CurrentUser:
    """Validate Bearer JWT access token, verify active status, and return user claims."""
    if not credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing authentication token",
        )
    try:
        payload = jwt.decode(
            credentials.credentials,
            settings.JWT_SECRET_KEY,
            algorithms=[settings.JWT_ALGORITHM],
        )
        user_id = payload.get("sub")
        role = payload.get("role")
        school_id = payload.get("school_id")
        if not user_id or not role or not school_id or payload.get("type") == "refresh":
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid token payload",
            )
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from exc

    privileged = role in ("Admin", "HOD")
    try:
        changed_at = await session_store.get_password_changed_at(user_id, fail_closed=privileged)
    except session_store.SessionStoreUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Session verification temporarily unavailable. Please try again.",
        ) from exc
    if changed_at is not None:
        iat = payload.get("iat")
        if iat is None or float(iat) < changed_at:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Session has ended due to password reset",
            )

    if db is not None:
        now = time.monotonic()
        cached = _user_status_cache.get(user_id)
        if cached and cached[3] > now:
            user_status, role, school_id, _ = cached
        else:
            try:
                user_uuid = UUID(user_id)
            except ValueError as exc:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid token subject",
                ) from exc
            user = await UserRepository(db).get_by_id(user_uuid)
            if not user:
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="User not found",
                )
            user_status = user.status
            role = user.role
            school_id = str(user.school_id)
            _user_status_cache[user_id] = (
                user_status,
                role,
                school_id,
                now + _USER_CACHE_TTL_SECONDS,
            )
        if user_status != "Active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is suspended",
            )

    return CurrentUser(user_id=user_id, role=role, school_id=school_id)


def require_roles(*allowed_roles: str):
    """Enforce RBAC role membership."""

    async def _guard(
        current_user: CurrentUser = Depends(get_current_user),
    ) -> CurrentUser:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{current_user.role}' is not authorized for this resource",
            )
        return current_user

    return _guard


async def get_tenant_db(
    current_user: CurrentUser = Depends(get_current_user),
):
    """Yield an async DB session bound to the authenticated user's school_id for PostgreSQL RLS."""
    async for session in get_db(school_id=current_user.school_id):
        yield session
