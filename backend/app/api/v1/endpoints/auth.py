from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.database import get_db
from app.schemas.auth import LoginRequest, TokenResponse
from app.services.audit_service import AuditService
from app.services.auth_service import AuthService

REFRESH_COOKIE_NAME = "refresh_token"

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _set_refresh_cookie(response: Response, token: str) -> None:
    is_prod = settings.ENVIRONMENT != "development"
    response.set_cookie(
        key=REFRESH_COOKIE_NAME,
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
    db: AsyncSession = Depends(get_db),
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
    _set_refresh_cookie(response, refresh_token)
    return token


@router.post("/refresh", response_model=TokenResponse)
async def refresh(
    request: Request,
    response: Response,
    db: AsyncSession = Depends(get_db),
) -> TokenResponse:
    refresh_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if not refresh_token:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing refresh token",
        )
    token, new_refresh_token = await AuthService(db).refresh(refresh_token)
    _set_refresh_cookie(response, new_refresh_token)
    return token


@router.post("/logout")
async def logout(request: Request, response: Response) -> dict[str, str]:
    """Works with an expired access token: the refresh cookie identifies the session."""
    refresh_token = request.cookies.get(REFRESH_COOKIE_NAME)
    if refresh_token:
        await AuthService.logout(refresh_token)
    is_prod = settings.ENVIRONMENT != "development"
    response.delete_cookie(
        key=REFRESH_COOKIE_NAME,
        path="/",
        secure=is_prod,
        samesite="none" if is_prod else "lax",
    )
    return {"status": "logged_out"}
