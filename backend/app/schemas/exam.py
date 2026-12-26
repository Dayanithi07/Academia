from datetime import datetime, timezone
from uuid import UUID
from typing import Annotated, Literal

from app.schemas.common import ClassLevel
from pydantic import BaseModel, Field, StringConstraints, field_validator, model_validator

# One answer is a short reply or an essay: cap it so a client cannot store megabytes.
AnswerText = Annotated[str, StringConstraints(max_length=20000)]


class ChapterWeightage(BaseModel):
    chapter: str = Field(..., max_length=255)
    weight_percent: int = Field(..., ge=1, le=100)


class AutoAssembleRequest(BaseModel):
    class_level: ClassLevel
    subject: str = Field(..., max_length=255)
    total_marks: int = Field(..., ge=10, le=200)
    weightages: list[ChapterWeightage] = Field(..., max_length=100)


class ExamCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    class_level: ClassLevel
    section: str | None = Field(default="All", max_length=32)
    subject: str = Field(..., max_length=255)
    duration_minutes: int = Field(..., ge=10, le=300)
    late_entry_minutes: int = Field(default=10, ge=0, le=120)
    total_marks: int = Field(..., ge=10, le=200)
    publish: bool = False
    question_ids: list[UUID] | None = Field(default=None, max_length=500)
    question_marks: dict[str, int] | None = Field(default=None, max_length=500)
    opens_at: datetime | None = None
    closes_at: datetime | None = None
    violation_policy: Literal["warn", "auto_submit"] = "warn"
    max_violations: int = Field(default=3, ge=1, le=10)

    @model_validator(mode="after")
    def _window_is_aware(self):
        for value in (self.opens_at, self.closes_at):
            if value is not None and value.tzinfo is None:
                raise ValueError("Times must include a timezone")
        return self


class ExamOut(BaseModel):
    id: UUID
    title: str
    school_id: UUID
    class_level: int
    section: str | None = "All"
    subject: str = Field(..., max_length=255)
    duration_minutes: int
    late_entry_minutes: int | None = 10
    total_marks: int
    active_takers: int
    status: str
    opens_at: datetime | None = None
    closes_at: datetime | None = None
    violation_policy: str = "warn"
    max_violations: int = 3
    question_marks: dict[str, int] | None = None

    model_config = {"from_attributes": True}

    @model_validator(mode="after")
    def _effective_status(self):
        """A published exam is Scheduled before it opens and Completed after it closes."""
        self.status = effective_status(self.status, self.opens_at, self.closes_at)
        return self


def effective_status(
    status: str, opens_at: datetime | None, closes_at: datetime | None, now: datetime | None = None
) -> str:
    if status != "Live":
        return status
    now = now or datetime.now(timezone.utc)
    if closes_at is not None and now >= closes_at:
        return "Completed"
    if opens_at is not None and now < opens_at:
        return "Scheduled"
    return status


class LiveExamQuestionOut(BaseModel):
    """Student-facing live question payload — NEVER includes answer keys or model answers."""

    id: UUID
    stem: str
    marks: int
    options: list[str] | None = None


class ExamStartResponse(BaseModel):
    attempt_id: UUID
    exam_id: UUID
    server_deadline: datetime
    questions: list[LiveExamQuestionOut]
    saved_answers: dict[str, str] = {}
    saved_marked_ids: list[str] = []
    violation_policy: str = "warn"
    max_violations: int = 3
    question_marks: dict[str, int] | None = None
    violation_count: int = 0


class AutosaveRequest(BaseModel):
    attempt_id: UUID
    answers: dict[str, AnswerText] = Field(..., max_length=500)
    marked_ids: list[str] = Field(default=[], max_length=500)


class ExamSubmitRequest(BaseModel):
    attempt_id: UUID
    idempotency_key: str = Field(..., min_length=4, max_length=255)
    answers: dict[str, AnswerText] = Field(..., max_length=500)


AttemptEventKind = Literal[
    "tab_hidden", "fullscreen_exit", "window_blur", "copy", "paste", "contextmenu", "fullscreen_denied"
]
# Only these two count towards the teacher's violation limit.
COUNTED_EVENT_KINDS = frozenset({"tab_hidden", "fullscreen_exit"})


class AttemptEventIn(BaseModel):
    kind: AttemptEventKind
    duration_ms: int | None = Field(default=None, ge=0, le=86_400_000)


class AttemptEventsRequest(BaseModel):
    attempt_id: UUID
    events: list[AttemptEventIn] = Field(..., min_length=1, max_length=20)


class AttemptEventsResponse(BaseModel):
    violation_count: int
    max_violations: int
    violation_policy: str
    auto_submitted: bool = False


class AttemptEventOut(BaseModel):
    kind: str
    duration_ms: int | None
    occurred_at: datetime

    model_config = {"from_attributes": True}


class SubjectiveGradeRequest(BaseModel):
    score: float | None = Field(default=None, ge=0, le=1000)
    remarks: str | None = Field(default=None, max_length=2000)
    question_scores: dict[str, float] | None = Field(default=None, max_length=500)
    question_remarks: dict[str, str] | None = Field(default=None, max_length=500)


class AppealRequest(BaseModel):
    question_ids: list[str] = Field(default=[], max_length=200)
    reason: str = Field(..., min_length=3, max_length=2000)


class ExamAttemptOut(BaseModel):
    id: UUID
    exam_id: UUID
    student_id: UUID
    student_name: str
    started_at: datetime
    submitted_at: datetime | None
    score: float | None
    max_score: float
    status: str
    submit_reason: str | None = None
    violation_count: int = 0
    remarks: str | None = None
    student_confirmed: bool = False
    student_confirmed_at: datetime | None = None
    appeal_status: str = "None"
    appeal_question_ids: list[str] | None = None
    appeal_reason: str | None = None
    appealed_at: datetime | None = None

    model_config = {"from_attributes": True}

    @field_validator("violation_count", mode="before")
    @classmethod
    def _none_is_zero(cls, value):
        return 0 if value is None else value

    @field_validator("student_confirmed", mode="before")
    @classmethod
    def _none_is_false(cls, value):
        return False if value is None else value

    @field_validator("appeal_status", mode="before")
    @classmethod
    def _none_is_none_str(cls, value):
        return "None" if value is None else value
