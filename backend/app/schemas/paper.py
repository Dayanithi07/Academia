from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, Field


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
    hod_feedback: str | None
    created_at: datetime

    model_config = {"from_attributes": True}


class QuestionUpdate(BaseModel):
    stem: str | None = None
    subject: str | None = None
    chapter: str | None = None
    topic: str | None = None
    marks: int | None = Field(default=None, ge=1, le=20)
    difficulty: str | None = Field(default=None, pattern="^(Easy|Medium|Hard)$")
    options: list[str] | None = Field(default=None, max_length=4)
    correct_option: int | None = Field(default=None, ge=0, le=3)


class QuestionCreate(BaseModel):
    stem: str = Field(..., min_length=5)
    board: str = Field(..., pattern="^(CBSE|ICSE)$")
    class_level: int = Field(..., ge=10, le=12)
    subject: str
    chapter: str
    topic: str
    marks: int = Field(..., ge=1, le=20)
    difficulty: str = Field(..., pattern="^(Easy|Medium|Hard)$")
    options: list[str] | None = Field(default=None, max_length=4)
    correct_option: int | None = Field(default=None, ge=0, le=3)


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
    options: list[str] | None = None
    correct_option: int | None = None

    model_config = {"from_attributes": True}


class HodRejectRequest(BaseModel):
    feedback: str = Field(..., min_length=3, max_length=1000)


class DuplicateResolveRequest(BaseModel):
    resolution: str = Field(..., pattern="^(Retained|Flagged)$")


class TakedownSubmitRequest(BaseModel):
    reason: str = Field(..., min_length=5, max_length=1000)
