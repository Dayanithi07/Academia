import asyncio
from datetime import datetime, timedelta, timezone
from fastapi import HTTPException, status
from jose import JWTError, jwt
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import create_access_token, verify_password
from app.repositories.user_repo import UserRepository
from app.schemas.auth import TokenResponse


def _create_refresh_token(subject: str, role: str, school_id: str) -> str:
    expire = datetime.now(timezone.utc) + timedelta(
        days=settings.REFRESH_TOKEN_EXPIRE_DAYS
    )
    payload = {
        "sub": subject,
        "role": role,
        "school_id": school_id,
        "type": "refresh",
        "exp": expire,
    }
    return jwt.encode(
        payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM
    )


class AuthService:
    def __init__(self, db: AsyncSession) -> None:
        self.users = UserRepository(db)

    async def login(self, email: str, password: str) -> TokenResponse:
        user = await self.users.get_by_email(email)
        # Hashing is slow by design; keep it off the event loop so logins do not queue.
        if not user or not await asyncio.to_thread(verify_password, password, user.password_hash):
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid email or password",
            )
        if user.status != "Active":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Account is suspended",
            )
        user.last_login = datetime.now(timezone.utc)
        await self.users.save(user)
        uid = str(user.id)
        sid = str(user.school_id)
        return TokenResponse(
            access_token=create_access_token(uid, user.role, sid),
            refresh_token=_create_refresh_token(uid, user.role, sid),
            role=user.role,
            school_id=sid,
            user_id=uid,
        )

    async def refresh(self, refresh_token: str) -> TokenResponse:
        try:
            payload = jwt.decode(
                refresh_token,
                settings.JWT_SECRET_KEY,
                algorithms=[settings.JWT_ALGORITHM],
            )
            if payload.get("type") != "refresh":
                raise HTTPException(
                    status_code=status.HTTP_401_UNAUTHORIZED,
                    detail="Invalid refresh token",
                )
            uid = payload["sub"]
            role = payload["role"]
            sid = payload["school_id"]
            return TokenResponse(
                access_token=create_access_token(uid, role, sid),
                refresh_token=_create_refresh_token(uid, role, sid),
                role=role,
                school_id=sid,
                user_id=uid,
            )
        except JWTError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail="Invalid or expired refresh token",
            ) from exc
