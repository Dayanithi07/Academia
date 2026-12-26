import logging
import re

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.database import get_admin_db
from app.repositories.user_repo import UserRepository
from app.schemas.auth import ForgotPasswordRequest, LoginRequest, ResetPasswordRequest, TokenResponse
from app.services.audit_service import AuditService
from app.services import email_service, session_store
from app.services.auth_service import AuthService

log = logging.getLogger(__name__)
REFRESH_COOKIE_NAME = "refresh_token"
_TAB_ID_RE = re.compile(r"^[A-Za-z0-9_-]{1,64}$")

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _cookie_name(request: Request) -> str:
    """Scope the HttpOnly refresh cookie per browser tab when X-Academia-Tab-Id is sent (F-12)."""
    tab_id = request.headers.get("x-academia-tab-id", "").strip()
    if tab_id and _TAB_ID_RE.match(tab_id):
        return f"{REFRESH_COOKIE_NAME}_{tab_id}"
    return REFRESH_COOKIE_NAME


def _set_refresh_cookie(response: Response, token: str, cookie_name: str = REFRESH_COOKIE_NAME) -> None:
    is_prod = settings.ENVIRONMENT != "development"
    response.set_cookie(
        key=cookie_name,
        value=token,
        httponly=True,
        secure=is_prod,
        samesite="none" if is_prod else "lax",
        path="/",
    )


@router.post("/login", response_model=TokenResponse)
async def login(
    body: LoginRequest,
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_admin_db),
) -> TokenResponse:
    ip = request.client.host if request.client else "unknown"
    token, refresh_token = await AuthService(db).login(body.email, body.password, ip)
    if db is not None:
        await AuditService(db).record(
            actor=token.name or token.user_id,
            actor_role=token.role,
            school=token.school_id,
            action="auth.login",
            target_resource=body.email.lower(),
            ip_address=ip,
        )
    _set_refresh_cookie(response, refresh_token, _cookie_name(request))
    return token


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_admin_db),
) -> TokenResponse:
    cookie_name = _cookie_name(request)
    refresh_token = request.cookies.get(cookie_name)
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing refresh token",
        )
    token, new_refresh_token = await AuthService(db).refresh(refresh_token)
    _set_refresh_cookie(response, new_refresh_token, cookie_name)
    return token


@router.post("/logout")
async def logout(request: Request, response: Response) -> dict[str, str]:
    """Works with an expired access token: the refresh cookie identifies the session."""
    cookie_name = _cookie_name(request)
    refresh_token = request.cookies.get(cookie_name)
    if refresh_token:
        await AuthService.logout(refresh_token)
    is_prod = settings.ENVIRONMENT != "development"
    response.delete_cookie(
        key=cookie_name,
        path="/",
        secure=is_prod,
        samesite="none" if is_prod else "lax",
    )
    return {"status": "logged_out"}


FORGOT_PASSWORD_MESSAGE = "If an account exists for that email, a reset link has been sent."


async def _issue_and_send_reset(user_id: str, email: str) -> None:
    try:
        token = await email_service.create_reset_token(user_id)
        await email_service.send_password_reset_email(email, token)
    except Exception:  # never let a mail outage surface, it would also reveal the account
        log.warning("Password reset email failed", exc_info=True)


@router.post("/forgot-password")
async def forgot_password(
    body: ForgotPasswordRequest,
    request: Request,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_admin_db),
) -> dict[str, str]:
    ip = request.client.host if request.client else "unknown"
    if not await session_store.check_otp_rate_limit("reset", body.email, ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many reset requests. Try again in 15 minutes.",
        )
    user = await UserRepository(db).get_by_email(body.email)
    if user and user.status == "Active":
        # Sent after the response so timing does not show whether the account exists.
        background.add_task(_issue_and_send_reset, str(user.id), user.email)
    return {"detail": FORGOT_PASSWORD_MESSAGE}


@router.post("/reset-password")
async def reset_password(
    body: ResetPasswordRequest,
    request: Request,
    db: AsyncSession = Depends(get_admin_db),
) -> dict[str, str]:
    user = await AuthService(db).reset_password(body.token, body.password)
    await AuditService(db).record(
        actor=user.name or str(user.id),
        actor_role=user.role,
        school=str(user.school_id),
        action="auth.password_reset",
        target_resource=user.email.lower(),
        ip_address=request.client.host if request.client else "unknown",
    )
    return {"detail": "Password updated. You can now sign in."}
