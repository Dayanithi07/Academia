import asyncio
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from jose import JWTError, jwt
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.models.user import User
from app.repositories.user_repo import UserRepository
from app.schemas.auth import TokenResponse
from app.dependencies.auth import invalidate_user_cache
from app.services import email_service, session_store

# Checked when the email is unknown, so response time does not reveal which emails exist.
_DUMMY_HASH = hash_password("no-such-account")


def _create_refresh_token(user_id: str, session_id: str) -> str:
    now = datetime.now(timezone.utc)
    expire = now + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)
    payload = {
        "sub": user_id,
        "sid": session_id,
        "type": "refresh",
        "iat": now.timestamp(),
        "exp": expire,
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def _read_refresh_token(token: str) -> dict:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])
    except JWTError as exc:
        raise _unauthorized("Invalid or expired refresh token") from exc
    if payload.get("type") != "refresh" or not payload.get("sub") or not payload.get("sid"):
        raise _unauthorized("Invalid refresh token")
    return payload


def _unauthorized(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail=detail)


def _issue(user: User, session_id: str) -> tuple[TokenResponse, str]:
    uid, school_id = str(user.id), str(user.school_id)
    response = TokenResponse(
        access_token=create_access_token(uid, user.role, school_id),
        role=user.role,
        school_id=school_id,
        school_name=getattr(user, "school_name", None) or "",
        user_id=uid,
        name=user.name,
        class_level=getattr(user, "class_level", None),
        section=getattr(user, "section", None),
        subject=getattr(user, "subject", None),
    )
    return response, _create_refresh_token(uid, session_id)


class AuthService:
    def __init__(self, db: AsyncSession) -> None:
        self.users = UserRepository(db)

    async def login(self, email: str, password: str, ip: str) -> tuple[TokenResponse, str]:
        # The limiter (Valkey) and the account lookup (Postgres) do not depend on each
        # other, and each is a network round trip: wait for both at once.
        allowed, user = await asyncio.gather(
            session_store.register_login_attempt(email, ip),
            self.users.get_by_email(email),
        )
        if not allowed:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="Too many failed sign-ins. Try again in 15 minutes.",
            )
        # Hashing is slow by design; keep it off the event loop so logins do not queue.
        valid = await asyncio.to_thread(
            verify_password, password, user.password_hash if user else _DUMMY_HASH
        )
        if not user or not valid:
            raise _unauthorized("Invalid email or password")
        if user.status != "Active":
            await session_store.clear_login_attempt(email, ip)
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account is suspended")
        user.last_login = datetime.now(timezone.utc)
        await asyncio.gather(
            session_store.clear_login_attempt(email, ip),
            self.users.save(user),
        )
        return _issue(user, uuid4().hex)

    async def refresh(self, refresh_token: str) -> tuple[TokenResponse, str]:
        payload = _read_refresh_token(refresh_token)
        # Fast-path: reject tokens known to be revoked/expired before hitting DB.
        if await session_store.is_session_revoked(payload["sid"], fail_closed=False):
            raise _unauthorized("Session has ended")
        changed_at = await session_store.get_password_changed_at(payload["sub"], fail_closed=False)
        if changed_at is not None:
            iat = payload.get("iat")
            if iat is None or float(iat) < changed_at:
                raise _unauthorized("Session has ended due to password reset")
        # Role, school and status come from the database, never from the old token.
        user = await self.users.get_by_id(UUID(payload["sub"]))
        if not user or user.status != "Active":
            raise _unauthorized("Account is not active")
        if user.role in ("Admin", "HOD"):
            try:
                if await session_store.is_session_revoked(payload["sid"], fail_closed=True):
                    raise _unauthorized("Session has ended")
                changed_at = await session_store.get_password_changed_at(
                    payload["sub"], fail_closed=True
                )
            except session_store.SessionStoreUnavailableError as exc:
                raise HTTPException(
                    status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                    detail="Session verification temporarily unavailable. Please try again.",
                ) from exc
            if changed_at is not None:
                iat = payload.get("iat")
                if iat is None or float(iat) < changed_at:
                    raise _unauthorized("Session has ended due to password reset")
        return _issue(user, payload["sid"])

    @staticmethod
    async def logout(refresh_token: str) -> None:
        try:
            payload = _read_refresh_token(refresh_token)
        except HTTPException:
            return  # already unusable
        ttl = int(payload["exp"] - datetime.now(timezone.utc).timestamp())
        await session_store.revoke_session(payload["sid"], ttl)

    async def reset_password(self, token: str, password: str) -> User:
        invalid = HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="This reset link is invalid or has expired"
        )
        user_id = await email_service.consume_reset_token(token)
        user = await self.users.get_by_id(UUID(user_id)) if user_id else None
        if not user or user.status != "Active":
            raise invalid
        user.password_hash = await asyncio.to_thread(hash_password, password)
        await self.users.save(user)
        await session_store.set_password_changed_at(str(user.id))
        invalidate_user_cache(str(user.id))
        return user
