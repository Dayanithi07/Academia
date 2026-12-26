"""Student self-registration (Email OTP via Resend) + Admin approval endpoints."""

import logging
import uuid
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, status
from jose import JWTError, jwt
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core import cache_policy
from app.core.config import settings
from app.core.security import hash_password
from app.db.database import get_admin_db, get_db
from app.dependencies.auth import CurrentUser, require_roles
from app.models.registration import RegistrationRequest
from app.models.school import School
from app.models.user import User
from app.schemas.admin import normalize_role, validate_password_strength
from app.services.email_service import (
    EmailDeliveryError,
    send_email,
    send_otp_email,
    send_registration_notice_email,
    verify_otp_code,
)
from app.services.session_store import check_otp_rate_limit

log = logging.getLogger(__name__)
router = APIRouter(tags=["Registration"])


class SendOtpIn(BaseModel):
    email: EmailStr


class VerifyOtpIn(BaseModel):
    email: EmailStr
    otp: str = Field(min_length=6, max_length=6)


from app.schemas.common import ClassLevel


class AccountRequestIn(BaseModel):
    otp_token: str = Field(max_length=512)
    role: str = Field(default="Student", pattern="^(Student|Teacher|HOD)$")
    name: str = Field(min_length=2, max_length=120)
    roll_no: str = Field(default="", max_length=60)
    class_grade: ClassLevel = 10
    section: str | None = Field(default=None, max_length=32)
    subject: str | None = Field(default=None, max_length=100)
    school_id: uuid.UUID
    teacher_id: uuid.UUID | None = None
    password: str = Field(min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        return validate_password_strength(v)


class DecisionIn(BaseModel):
    decision: str = Field(pattern="^(Approved|Rejected)$")
    role: str | None = Field(default=None, pattern="^(Admin|HOD|Teacher|Student)$")

    @field_validator("role", mode="before")
    @classmethod
    def _normalize_role(cls, v: str | None) -> str | None:
        return normalize_role(v)


class RegistrationRequestUpdate(BaseModel):
    role: str | None = Field(default=None, pattern="^(Admin|HOD|Teacher|Student)$")
    name: str | None = Field(default=None, min_length=2, max_length=120)
    roll_no: str | None = Field(default=None, max_length=60)
    class_grade: ClassLevel | None = None
    section: str | None = Field(default=None, max_length=32)
    subject: str | None = Field(default=None, max_length=100)
    school_id: uuid.UUID | None = None
    teacher_id: uuid.UUID | None = None

    @field_validator("role", mode="before")
    @classmethod
    def _normalize_role(cls, v: str | None) -> str | None:
        return normalize_role(v)


def _serialize_registration_request(r: RegistrationRequest) -> dict:
    return {
        "id": str(r.id),
        "email": r.email,
        "role": r.role,
        "name": r.name,
        "roll_no": r.roll_no,
        "class_grade": r.class_grade,
        "section": r.section,
        "subject": r.subject,
        "school_id": str(r.school_id),
        "teacher_id": str(r.teacher_id) if r.teacher_id else None,
        "status": r.status,
        "created_at": r.created_at.isoformat(),
    }


@router.get("/auth/registration-options")
async def get_registration_options(
    request: Request,
    school_id: uuid.UUID | None = None,
    db: AsyncSession = Depends(get_db),
):
    async def load():
        schools_res = await db.execute(select(School).where(School.status == "Active"))
        schools = [{"id": str(s.id), "name": s.name, "code": s.code} for s in schools_res.scalars()]
        if school_id is None:
            return {"schools": schools, "teachers": []}
        teachers_res = await db.execute(
            select(User).where(
                User.role == "Teacher",
                User.status == "Active",
                User.school_id == school_id,
            )
        )
        teachers = [
            {"id": str(t.id), "name": t.name, "school_id": str(t.school_id)}
            for t in teachers_res.scalars()
        ]
        return {"schools": schools, "teachers": teachers}

    return await cache_policy.serve(
        request,
        cache_policy.PUBLIC,
        cache_policy.REGISTRATION,
        load,
        params={"school": str(school_id) if school_id else None},
    )


async def _send_registration_notice_safe(email: str, *, pending_approval: bool) -> None:
    try:
        await send_registration_notice_email(email, pending_approval=pending_approval)
    except Exception:
        log.warning("Registration notice email failed", exc_info=True)


@router.post("/auth/send-otp")
async def send_otp(
    payload: SendOtpIn,
    request: Request,
    background: BackgroundTasks,
    db: AsyncSession = Depends(get_db),
):
    ip = request.client.host if request.client else "unknown"
    email = payload.email.lower()
    if not await check_otp_rate_limit("send", email, ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many OTP requests. Please try again in 15 minutes.",
        )
    existing_user = await db.execute(select(User).where(func.lower(User.email) == email))
    if existing_user.scalar_one_or_none():
        # Avoid leaking account existence to the browser; notify the owner by email instead.
        background.add_task(_send_registration_notice_safe, email, pending_approval=False)
        return {"status": "otp_sent"}

    existing_req_res = await db.execute(
        select(RegistrationRequest).where(func.lower(RegistrationRequest.email) == email)
    )
    existing_req = existing_req_res.scalar_one_or_none()
    if existing_req:
        background.add_task(
            _send_registration_notice_safe,
            email,
            pending_approval=(existing_req.status == "Pending"),
        )
        return {"status": "otp_sent"}

    try:
        await send_otp_email(email)
    except EmailDeliveryError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    return {"status": "otp_sent"}


@router.post("/auth/verify-otp")
async def verify_otp(payload: VerifyOtpIn, request: Request):
    ip = request.client.host if request.client else "unknown"
    if not await check_otp_rate_limit("verify", payload.email, ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many OTP verification attempts. Please try again in 15 minutes.",
        )
    ok = await verify_otp_code(payload.email.lower(), payload.otp)
    if not ok:
        raise HTTPException(status_code=400, detail="Invalid or expired OTP")
    otp_token = jwt.encode(
        {
            "sub": payload.email.lower(),
            "type": "otp_verified",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=15),
        },
        settings.JWT_SECRET_KEY,
        algorithm="HS256",
    )
    return {"otp_token": otp_token}


@router.post("/auth/request-account", status_code=status.HTTP_201_CREATED)
async def request_account(payload: AccountRequestIn, db: AsyncSession = Depends(get_db)):
    try:
        claims = jwt.decode(payload.otp_token, settings.JWT_SECRET_KEY, algorithms=["HS256"])
        if claims.get("type") != "otp_verified":
            raise ValueError("invalid token type")
        email = str(claims["sub"]).lower()
    except (JWTError, KeyError, ValueError):
        raise HTTPException(status_code=400, detail="Invalid or expired OTP verification token")

    school = await db.get(School, payload.school_id)
    if not school:
        raise HTTPException(status_code=404, detail="Selected school not found")

    existing_req = await db.execute(
        select(RegistrationRequest).where(RegistrationRequest.email == email)
    )
    if existing_req.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="A registration request for this email already exists")

    req = RegistrationRequest(
        email=email,
        role=payload.role,
        name=payload.name.strip(),
        roll_no=payload.roll_no.strip(),
        class_grade=payload.class_grade,
        section=payload.section.strip() if payload.section and payload.section.strip() else None,
        subject=payload.subject.strip() if payload.subject and payload.subject.strip() else None,
        school_id=payload.school_id,
        teacher_id=payload.teacher_id,
        password_hash=hash_password(payload.password),
        status="Pending",
    )
    db.add(req)
    await db.commit()
    from app.repositories.notification_repo import NotificationRepository

    notes = NotificationRepository(db)
    detail = f"{req.name} requested a {req.role} account at {school.name}."
    await notes.emit_safe(
        school_id=school.id,
        target_role="Admin",
        title="New Registration Request",
        detail=detail,
        path="/admin/users",
    )
    await notes.emit_safe(
        school_id=school.id,
        target_role="HOD",
        title="New Registration Request",
        detail=detail,
        path="/hod",
    )
    return {"status": "pending_admin_approval", "request_id": str(req.id)}


@router.get("/admin/registration-requests")
async def list_registration_requests(
    _admin: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    res = await db.execute(
        select(RegistrationRequest).order_by(RegistrationRequest.created_at.desc())
    )
    return [_serialize_registration_request(r) for r in res.scalars()]


@router.patch("/admin/registration-requests/{request_id}")
async def update_registration_request(
    request_id: uuid.UUID,
    payload: RegistrationRequestUpdate,
    _admin: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    req = await db.get(RegistrationRequest, request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Registration request not found")

    school_name: str | None = None
    if payload.school_id is not None:
        school = await db.get(School, payload.school_id)
        if not school:
            raise HTTPException(status_code=404, detail="Selected school not found")
        req.school_id = payload.school_id
        school_name = school.name

    if payload.role is not None:
        req.role = payload.role
    if payload.name is not None:
        req.name = payload.name.strip()
    if payload.roll_no is not None:
        req.roll_no = payload.roll_no.strip()
    if payload.class_grade is not None:
        req.class_grade = payload.class_grade
    if payload.section is not None:
        req.section = payload.section.strip() or None
    if payload.subject is not None:
        req.subject = payload.subject.strip() or None
    if payload.teacher_id is not None:
        req.teacher_id = payload.teacher_id

    existing_user_res = await db.execute(
        select(User).where(func.lower(User.email) == req.email.lower())
    )
    existing_user = existing_user_res.scalar_one_or_none()
    if existing_user:
        if payload.role is not None:
            existing_user.role = req.role
        if payload.name is not None:
            existing_user.name = req.name
        if payload.school_id is not None:
            existing_user.school_id = req.school_id
            if school_name is not None:
                existing_user.school_name = school_name

    await db.commit()
    await db.refresh(req)
    return _serialize_registration_request(req)


@router.post("/admin/registration-requests/{request_id}/decision")
async def decide_registration_request(
    request_id: uuid.UUID,
    payload: DecisionIn,
    _admin: CurrentUser = Depends(require_roles("Admin")),
    db: AsyncSession = Depends(get_admin_db),
):
    req = await db.get(RegistrationRequest, request_id)
    if not req:
        raise HTTPException(status_code=404, detail="Registration request not found")
    if req.status != "Pending":
        raise HTTPException(status_code=400, detail="Request already processed")

    if payload.role is not None:
        req.role = payload.role

    req.status = payload.decision
    if payload.decision == "Approved":
        existing_user_res = await db.execute(
            select(User).where(func.lower(User.email) == req.email.lower())
        )
        if existing_user_res.scalar_one_or_none():
            raise HTTPException(
                status_code=400, detail="A user with this email already exists"
            )
        school = await db.get(School, req.school_id)
        db.add(
            User(
                name=req.name,
                email=req.email.lower(),
                school_id=req.school_id,
                school_name=school.name if school else "",
                role=req.role,
                class_level=req.class_grade if req.role in ("Student", "Teacher", "HOD") else None,
                section=req.section if req.role == "Student" else None,
                subject=req.subject if req.role in ("Teacher", "HOD") else None,
                password_hash=req.password_hash,
                status="Active",
            )
        )
        await db.commit()
        await cache_policy.users_changed()
        await send_email(
            req.email,
            "Academia — Your Account Has Been Approved",
            f"<p>Hi {req.name}, your Academia {req.role.lower()} account has been approved by the Admin. You can now sign in.</p>",
        )
    else:
        await db.commit()

    return {"status": req.status, "role": req.role}
