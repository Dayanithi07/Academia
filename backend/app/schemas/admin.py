from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field, field_validator

from app.schemas.common import ClassLevel

_ROLE_MAP = {
    "admin": "Admin",
    "hod": "HOD",
    "teacher": "Teacher",
    "student": "Student",
}


def normalize_role(value: str | None) -> str | None:
    """Normalize role names case-insensitively to canonical DB values."""
    if value is None:
        return None
    return _ROLE_MAP.get(value.strip().lower(), value.strip())


class SchoolCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    code: str = Field(..., min_length=2, max_length=32)
    board: str = Field(..., pattern="^(CBSE|ICSE)$")
    classes: list[int] = Field(..., min_length=1, max_length=12)
    status: str = Field(default="Active", pattern="^(Active|Inactive)$")


class SchoolUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=255)
    code: str | None = Field(default=None, min_length=2, max_length=32)
    board: str | None = Field(default=None, pattern="^(CBSE|ICSE)$")
    classes: list[int] | None = Field(default=None, min_length=1, max_length=12)
    status: str | None = Field(default=None, pattern="^(Active|Inactive)$")


class SchoolOut(BaseModel):
    id: UUID
    name: str
    code: str
    board: str
    classes: list[int]
    students: int
    status: str

    model_config = {"from_attributes": True}


def validate_password_strength(password: str) -> str:
    """Enforce minimum 8 chars with at least one letter and one digit."""
    if len(password) < 8 or not any(c.isalpha() for c in password) or not any(c.isdigit() for c in password):
        raise ValueError("Password must be at least 8 characters and include at least one letter and one digit")
    return password


class UserCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    email: EmailStr
    school_id: UUID
    role: str = Field(..., pattern="^(Admin|HOD|Teacher|Student)$")
    class_level: ClassLevel | None = None
    section: str | None = Field(default=None, max_length=32)
    subject: str | None = Field(default=None, max_length=100)
    password: str = Field(..., min_length=8, max_length=128)

    @field_validator("password")
    @classmethod
    def _validate_password(cls, v: str) -> str:
        return validate_password_strength(v)

    @field_validator("role", mode="before")
    @classmethod
    def _normalize_role(cls, v: str) -> str:
        return normalize_role(v) or v


class UserUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=255)
    email: EmailStr | None = None
    school_id: UUID | None = None
    role: str | None = Field(default=None, pattern="^(Admin|HOD|Teacher|Student)$")
    class_level: ClassLevel | None = None
    section: str | None = Field(default=None, max_length=32)
    subject: str | None = Field(default=None, max_length=100)
    status: str | None = Field(default=None, pattern="^(Active|Suspended)$")

    @field_validator("role", mode="before")
    @classmethod
    def _normalize_role(cls, v: str | None) -> str | None:
        return normalize_role(v)


class UserOut(BaseModel):
    id: UUID
    name: str
    email: str
    school_id: UUID
    school_name: str | None
    role: str
    class_level: int | None = None
    section: str | None = None
    subject: str | None = None
    status: str
    last_login_at: datetime | None = Field(default=None, validation_alias="last_login")

    model_config = {"from_attributes": True}


class BulkImportRequest(BaseModel):
    csv_text: str = Field(..., max_length=1_000_000)


class ContentGrantCreate(BaseModel):
    source_school: str = Field(..., max_length=255)
    target_school: str = Field(..., max_length=255)
    resource_title: str = Field(..., min_length=2, max_length=255)
    expires_at: datetime


class ContentGrantOut(BaseModel):
    id: UUID
    source_school: str
    target_school: str
    resource_title: str
    granted_by: str
    expires_at: datetime
    active: bool

    model_config = {"from_attributes": True}


class TakedownResolveRequest(BaseModel):
    decision: str = Field(..., pattern="^(Approved|Dismissed)$")


class SchoolContentItemOut(BaseModel):
    id: UUID
    title: str
    school_id: UUID
    school: str
    board: str
    class_level: int
    subject: str
    chapter: str
    topic: str
    question_count: int
    status: str
    visibility: str = "Public"
    admin_approval_status: str = "Pending"
    flag_state: str
    updated_at: datetime


class ContentStatusUpdateRequest(BaseModel):
    status: str = Field(..., pattern="^(Approved|Rejected)$")
    hod_feedback: str | None = Field(default=None, max_length=1000)


class TelemetryCountsOut(BaseModel):
    schools: int
    users: int
    papers: int
    questions: int
    attempts: int
    active_concurrent_exams: int
    active_exam_takers: int
    concurrent_takers_cap: int = 1000


class ActivityItemOut(BaseModel):
    id: str
    description: str
    time_ago: str
    timestamp: datetime
    source: str


class TelemetryOut(BaseModel):
    db_healthy: bool
    redis_healthy: bool
    api_latency_ms: float
    api_avg_response_ms: float
    postgres_rls_status: str
    error_rate_percent: float
    counts: TelemetryCountsOut
    recent_activities: list[ActivityItemOut]
    # This worker's response-cache counters since it started: hit, miss, bypass, error.
    cache: dict[str, int] = {}
