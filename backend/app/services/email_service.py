"""Email (Resend or SMTP) + Valkey OTP verification service."""

import hashlib
import logging
import smtplib
from email.message import EmailMessage
import secrets
import time
import httpx
import redis.asyncio as aioredis
from fastapi.concurrency import run_in_threadpool
from redis.exceptions import RedisError

from app.core.config import settings

logger = logging.getLogger(__name__)
_redis_client: aioredis.Redis | None = None
_otp_mem_store: dict[str, tuple[str, float]] = {}
_OTP_TTL_SECONDS = 15 * 60
_reset_mem_store: dict[str, tuple[str, float]] = {}
RESET_TTL_SECONDS = 30 * 60


def _get_redis() -> aioredis.Redis:
    global _redis_client
    if _redis_client is None:
        _redis_client = aioredis.from_url(settings.REDIS_URL, decode_responses=True)
    return _redis_client


def _send_smtp_sync(to_email: str, subject: str, html_body: str) -> None:
    msg = EmailMessage()
    msg["From"] = settings.SMTP_FROM or settings.SMTP_USERNAME
    msg["To"] = to_email
    msg["Subject"] = subject
    msg.set_content("This message needs an HTML-capable email client.")
    msg.add_alternative(html_body, subtype="html")
    with smtplib.SMTP(settings.SMTP_HOST, settings.SMTP_PORT, timeout=settings.SMTP_TIMEOUT_SECONDS) as smtp:
        if settings.SMTP_STARTTLS:
            smtp.starttls()
        if settings.SMTP_USERNAME:
            smtp.login(settings.SMTP_USERNAME, settings.SMTP_PASSWORD)
        smtp.send_message(msg)


async def _send_via_smtp(to_email: str, subject: str, html_body: str) -> None:
    if not settings.SMTP_USERNAME and not settings.SMTP_FROM:
        return
    try:
        await run_in_threadpool(_send_smtp_sync, to_email, subject, html_body)
    except Exception as exc:  # never break the request that triggered the email
        logger.warning("SMTP email failed (%s)", type(exc).__name__)


class EmailDeliveryError(RuntimeError):
    """Raised when an interactive email (such as an OTP) cannot be delivered."""


async def send_email(to_email: str, subject: str, html_body: str) -> None:
    if settings.EMAIL_PROVIDER.strip().lower() == "smtp":
        await _send_via_smtp(to_email, subject, html_body)
        return
    if not settings.RESEND_API_KEY:
        return
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            resp = await client.post(
                "https://api.resend.com/emails",
                headers={
                    "Authorization": f"Bearer {settings.RESEND_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "from": settings.RESEND_FROM_EMAIL,
                    "to": [to_email],
                    "subject": subject,
                    "html": html_body,
                },
            )
            resp.raise_for_status()
    except httpx.HTTPError as exc:
        logger.warning("Resend email delivery failed (%s)", type(exc).__name__)
        raise EmailDeliveryError(
            "Email delivery is currently unavailable. Please ask your school admin to create your account or try again later."
        ) from exc


async def send_otp_email(email: str) -> str:
    otp = f"{secrets.randbelow(1_000_000):06d}"
    key = f"otp:{email.lower()}"
    try:
        r = _get_redis()
        await r.setex(key, _OTP_TTL_SECONDS, otp)
    except RedisError:
        _otp_mem_store[key] = (otp, time.monotonic() + _OTP_TTL_SECONDS)
    html_body = f"""
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;background:#f8fafc;padding:32px 16px;color:#0f172a;">
      <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <div style="background:#0f172a;padding:20px 24px;color:#ffffff;">
          <h1 style="margin:0;font-size:18px;font-weight:600;letter-spacing:-0.01em;">Academia</h1>
          <p style="margin:4px 0 0;font-size:12px;color:#94a3b8;">Multi-School Board Examination Platform</p>
        </div>
        <div style="padding:24px;">
          <h2 style="margin:0 0 8px;font-size:16px;font-weight:600;">Verify your email address</h2>
          <p style="margin:0 0 20px;font-size:14px;line-height:1.5;color:#475569;">
            Use the 6-digit verification code below to complete your student account request. This code expires in <strong>10 minutes</strong>.
          </p>
          <div style="background:#f1f5f9;border:1px solid #cbd5e1;border-radius:8px;padding:16px;text-align:center;margin-bottom:20px;">
            <span style="font-family:'JetBrains Mono',monospace;font-size:28px;font-weight:700;letter-spacing:6px;color:#0f172a;">{otp}</span>
          </div>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
            If you did not request this code, you can safely ignore this email. Never share your verification code with anyone.
          </p>
        </div>
      </div>
    </div>
    """
    await send_email(email, "Academia — Your 6-Digit Verification Code", html_body)
    return otp


async def verify_otp_code(email: str, otp: str) -> bool:
    key = f"otp:{email.lower()}"
    stored: str | None = None
    used_mem = False
    try:
        r = _get_redis()
        stored = await r.get(key)
    except RedisError:
        used_mem = True
        entry = _otp_mem_store.get(key)
        if entry and entry[1] > time.monotonic():
            stored = entry[0]
        else:
            _otp_mem_store.pop(key, None)

    if not stored or stored != otp.strip():
        return False

    if used_mem:
        _otp_mem_store.pop(key, None)
    else:
        try:
            await _get_redis().delete(key)
        except RedisError:
            _otp_mem_store.pop(key, None)
    return True


def _reset_key(token: str) -> str:
    """Only a hash is stored, so a leaked cache does not hand out working reset links."""
    return f"pwreset:{hashlib.sha256(token.encode()).hexdigest()}"


def reset_link(token: str) -> str:
    base = (settings.FRONTEND_URL or settings.CORS_ORIGINS[0]).rstrip("/")
    return f"{base}/reset-password?token={token}"


async def create_reset_token(user_id: str) -> str:
    token = secrets.token_urlsafe(32)
    key = _reset_key(token)
    try:
        await _get_redis().setex(key, RESET_TTL_SECONDS, user_id)
    except RedisError:
        _reset_mem_store[key] = (user_id, time.monotonic() + RESET_TTL_SECONDS)
    return token


async def consume_reset_token(token: str) -> str | None:
    """Return the user id for a valid token and delete it, so a link works once."""
    key = _reset_key(token)
    try:
        found = await _get_redis().getdel(key)
    except RedisError:
        found = None
    entry = _reset_mem_store.pop(key, None)
    if found is None and entry and entry[1] > time.monotonic():
        found = entry[0]
    return found


async def send_password_reset_email(email: str, token: str) -> None:
    link = reset_link(token)
    html_body = f"""
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;padding:24px;color:#0f172a;">
      <h2 style="margin:0 0 8px;font-size:16px;">Reset your Academia password</h2>
      <p style="font-size:14px;line-height:1.5;color:#475569;">
        Use the button below to choose a new password. The link works once and expires in
        <strong>30 minutes</strong>.
      </p>
      <p><a href="{link}" style="display:inline-block;background:#0f172a;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-size:14px;">Choose a new password</a></p>
      <p style="font-size:12px;color:#64748b;">If you did not ask for this, you can ignore this email.</p>
    </div>
    """
    await send_email(email, "Academia — Reset your password", html_body)


async def send_registration_notice_email(email: str, *, pending_approval: bool = False) -> None:
    """Send a neutral security notice when registration is attempted for an existing or pending email."""
    if pending_approval:
        subject = "Academia — Registration Request Already Pending"
        heading = "Your registration request is awaiting approval"
        message = (
            "Someone attempted to register an Academia account with your email address. "
            "Your account request is already submitted and waiting for Admin approval. "
            "You will receive an email once it is reviewed."
        )
    else:
        subject = "Academia — Account Already Exists"
        heading = "Registration attempt notice"
        message = (
            "Someone attempted to register an Academia account with your email address. "
            "An account with this email already exists. If this was you, please sign in "
            "or use <strong>Forgot Password</strong> on the login page."
        )

    html_body = f"""
    <div style="font-family:Inter,system-ui,-apple-system,sans-serif;background:#f8fafc;padding:32px 16px;color:#0f172a;">
      <div style="max-width:480px;margin:0 auto;background:#ffffff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden;">
        <div style="background:#0f172a;padding:20px 24px;color:#ffffff;">
          <h1 style="margin:0;font-size:18px;font-weight:600;letter-spacing:-0.01em;">Academia</h1>
          <p style="margin:4px 0 0;font-size:12px;color:#94a3b8;">Multi-School Board Examination Platform</p>
        </div>
        <div style="padding:24px;">
          <h2 style="margin:0 0 8px;font-size:16px;font-weight:600;">{heading}</h2>
          <p style="margin:0 0 16px;font-size:14px;line-height:1.5;color:#475569;">{message}</p>
          <p style="margin:0;font-size:12px;line-height:1.5;color:#64748b;">
            If you did not initiate this request, you can safely ignore this email.
          </p>
        </div>
      </div>
    </div>
    """
    await send_email(email, subject, html_body)
