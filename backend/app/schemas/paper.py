from datetime import datetime
from typing import Literal
from uuid import UUID
from pydantic import BaseModel, Field, field_validator

from app.schemas.common import ClassLevel


class PaperOut(BaseModel):
    id: UUID
    school_id: UUID
    title: str
    board: str
    class_level: int
    subject: str
    chapter: str
    topic: str | None
    resource_type: str
    year: str
    r2_key: str
    status: str
    visibility: str = "Private"
    admin_approval_status: str = "None"
    hod_feedback: str | None
    created_at: datetime
    question_count: int = 0

    model_config = {"from_attributes": True}


class PaperRename(BaseModel):
    title: str = Field(..., min_length=2, max_length=255)


class QuestionUpdate(BaseModel):
    stem: str | None = Field(default=None, max_length=5000)
    subject: str | None = Field(default=None, max_length=255)
    chapter: str | None = Field(default=None, max_length=255)
    topic: str | None = Field(default=None, max_length=255)
    marks: int | None = Field(default=None, ge=1, le=20)
    difficulty: str | None = Field(default=None, pattern="^(Easy|Medium|Hard)$")
    options: list[str] | None = Field(default=None, max_length=4)
    correct_option: int | None = Field(default=None, ge=0, le=3)
    source_page: int | None = Field(default=None, ge=1)


class QuestionCreate(BaseModel):
    stem: str = Field(..., min_length=5, max_length=5000)
    board: str = Field(..., pattern="^(CBSE|ICSE)$")
    class_level: ClassLevel
    subject: str = Field(..., max_length=255)
    chapter: str = Field(..., max_length=255)
    topic: str = Field(..., max_length=255)
    marks: int = Field(..., ge=1, le=20)
    difficulty: str = Field(..., pattern="^(Easy|Medium|Hard)$")
    options: list[str] | None = Field(default=None, max_length=4)
    correct_option: int | None = Field(default=None, ge=0, le=3)
    source_page: int | None = Field(default=None, ge=1)


class QuestionOut(BaseModel):
    id: UUID
    paper_id: UUID
    school_id: UUID
    stem: str
    board: str
    class_level: int
    subject: str
    chapter: str
    topic: str
    marks: int
    difficulty: str
    confidence: float
    status: str
    version: int | None = 1
    pending_edit: dict | None = None
    edit_status: str | None = "None"
    edit_feedback: str | None = None
    options: list[str] | None = None
    correct_option: int | None = None
    source_page: int | None = None
    variant_of: UUID | None = None
    # Filled in by the question bank listing, which joins the paper the question came from.
    paper_title: str | None = None
    resource_type: str | None = None
    paper_year: str | None = None
    is_pyq: bool = False
    is_important: bool = False
    importance: Literal["High", "Medium", "Low"] | None = None
    created_at: datetime | None = None

    model_config = {"from_attributes": True}

    @field_validator("is_important", mode="before")
    @classmethod
    def _none_is_false(cls, v):
        return bool(v)


class QuestionImportanceUpdate(BaseModel):
    is_important: bool
    importance: Literal["High", "Medium", "Low"] | None = None


class QuestionVersionOut(BaseModel):
    id: UUID
    question_id: UUID
    paper_id: UUID
    version: int
    stem: str
    chapter: str
    topic: str
    marks: int
    difficulty: str
    options: list[str] | None = None
    correct_option: int | None = None
    source_page: int | None = None
    variant_of: UUID | None = None
    edited_by_id: UUID | None = None
    approved_by_id: UUID | None = None
    change_summary: str | None = None
    created_at: datetime

    model_config = {"from_attributes": True}


class HodApproveRequest(BaseModel):
    visibility: str = Field(default="Private", pattern="^(Private|Public)$")


class HodRejectRequest(BaseModel):
    feedback: str = Field(..., min_length=3, max_length=1000)


class DuplicateSideOut(BaseModel):
    id: UUID
    paper_id: UUID | None = None
    stem: str
    marks: int
    chapter: str
    subject: str
    class_level: int


class DuplicateOut(BaseModel):
    id: UUID
    similarity_score: float
    resolution: str
    hod_note: str | None = None
    teacher_note: str | None = None
    source: DuplicateSideOut | None = None
    candidate: DuplicateSideOut | None = None


class DuplicateResolveRequest(BaseModel):
    resolution: str = Field(..., pattern="^(Retained|Flagged|TeacherReview|Removed|Variant)$")
    note: str | None = Field(default=None, max_length=1000)


class TeacherDuplicateResponseRequest(BaseModel):
    action: str = Field(..., pattern="^(remove|keep)$")
    note: str | None = Field(default=None, max_length=1000)


class TakedownSubmitRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=1000)
