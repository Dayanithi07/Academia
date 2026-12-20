from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field


class ChapterWeightage(BaseModel):
    chapter: str
    weight_percent: int = Field(..., ge=1, le=100)


class AutoAssembleRequest(BaseModel):
    class_level: int = Field(..., ge=10, le=12)
    subject: str
    total_marks: int = Field(..., ge=10, le=200)
    weightages: list[ChapterWeightage]


class ExamCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    class_level: int = Field(..., ge=10, le=12)
    subject: str
    duration_minutes: int = Field(..., ge=10, le=300)
    total_marks: int = Field(..., ge=10, le=200)
    publish: bool = False
    question_ids: list[UUID] | None = None


class ExamOut(BaseModel):
    id: UUID
    title: str
    school_id: UUID
    class_level: int
    subject: str
    duration_minutes: int
    total_marks: int
    active_takers: int
    status: str

    model_config = {"from_attributes": True}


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


class AutosaveRequest(BaseModel):
    attempt_id: UUID
    answers: dict[str, str]
    marked_ids: list[str] = []


class ExamSubmitRequest(BaseModel):
    attempt_id: UUID
    idempotency_key: str = Field(..., min_length=4, max_length=255)
    answers: dict[str, str]


class SubjectiveGradeRequest(BaseModel):
    score: float = Field(..., ge=0)
    remarks: str | None = None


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

    model_config = {"from_attributes": True}
