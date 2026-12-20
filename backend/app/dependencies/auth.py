from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.database import get_db

bearer_scheme = HTTPBearer(auto_error=False)


class CurrentUser:
    """Authenticated user context extracted from JWT claims."""

    def __init__(self, user_id: str, role: str, school_id: str) -> None:
        self.user_id = user_id
        self.role = role
        self.school_id = school_id


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> CurrentUser:
    """Validate Bearer JWT access token and return user claims."""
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
        return CurrentUser(user_id=user_id, role=role, school_id=school_id)
    except JWTError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
        ) from exc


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
