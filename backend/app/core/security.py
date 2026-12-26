from datetime import datetime, timedelta, timezone
from argon2 import PasswordHasher
from jose import jwt
from app.core.config import settings

ph = PasswordHasher()


def hash_password(plain_password: str) -> str:
    """Hash passwords using Argon2id."""
    return ph.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify an Argon2 password hash."""
    try:
        return ph.verify(password_hash, plain_password)
    except Exception:
        return False


def create_access_token(subject: str, role: str, school_id: str) -> str:
    """Create short-lived JWT access token (5-10 minutes)."""
    now = datetime.now(timezone.utc)
    expire = now + timedelta(
        minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES
    )
    payload = {
        "sub": subject,
        "role": role,
        "school_id": school_id,
        "iat": now.timestamp(),
        "exp": expire,
    }
    return jwt.encode(payload, settings.JWT_SECRET_KEY, algorithm=settings.JWT_ALGORITHM)
