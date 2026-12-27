from pathlib import Path
from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

_ROOT_ENV = Path(__file__).resolve().parents[3] / ".env"


class Settings(BaseSettings):
    """Runtime configuration loaded from environment variables."""

    APP_NAME: str = "Academia"
    ENVIRONMENT: str = "development"
    DATABASE_URL: str = "postgresql+asyncpg://postgres:postgres@postgres:5432/academia"
    REDIS_URL: str = "redis://redis:6379/0"
    CACHE_ENABLED: bool = True  # response cache on Valkey; see docs/architecture/CACHING.md
    CELERY_BROKER_URL: str = "amqp://guest:guest@rabbitmq:5672//"

    JWT_SECRET_KEY: str = "change-me-in-production"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 10
    REFRESH_TOKEN_EXPIRE_DAYS: int = 7

    R2_ENDPOINT_URL: str = ""
    R2_ACCESS_KEY_ID: str = ""
    R2_SECRET_ACCESS_KEY: str = ""
    R2_BUCKET_NAME: str = "academia-papers"

    GEMINI_API_KEY: str = ""
    GEMINI_API_KEY_FALLBACK: str = ""  # optional second key, tried when the first is rate-limited or failing
    GEMINI_MODEL: str = "gemini-2.5-flash"
    SENTRY_DSN: str = ""
    RESEND_API_KEY: str = ""
    RESEND_FROM_EMAIL: str = "Academia <onboarding@resend.dev>"
    # "resend" (default) or "smtp" (e.g. Gmail with an app password).
    EMAIL_PROVIDER: str = "resend"
    SMTP_HOST: str = "smtp.gmail.com"
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    SMTP_STARTTLS: bool = True
    SMTP_TIMEOUT_SECONDS: float = 10.0
    # Public address of the web app, used in emailed links. Falls back to the first CORS origin.
    FRONTEND_URL: str = ""
    CORS_ORIGINS: list[str] = ["http://localhost:3000", "http://localhost:5173"]

    @field_validator("DATABASE_URL")
    @classmethod
    def _use_asyncpg_driver(cls, url: str) -> str:
        """Accept the postgres:// form that hosts such as Aiven hand out."""
        scheme, sep, rest = url.strip().partition("://")
        if scheme in ("postgres", "postgresql"):
            scheme = "postgresql+asyncpg"
        return f"{scheme}{sep}{rest}"

    @model_validator(mode="after")
    def _require_real_secret_in_production(self):
        secret = self.JWT_SECRET_KEY
        placeholder = any(word in secret.lower() for word in ("change", "replace", "ci-test"))
        if self.ENVIRONMENT == "production" and (placeholder or len(secret) < 32):
            raise ValueError("Set JWT_SECRET_KEY to a random value of at least 32 characters")
        return self

    model_config = SettingsConfigDict(env_file=str(_ROOT_ENV), extra="ignore")


settings = Settings()
