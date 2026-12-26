"""Pydantic schemas for the Shared Teacher Workspace API."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


WorkspaceStatus = Literal["Draft", "Ready", "Submitted", "Archived"]
QuestionType = Literal["mcq", "short", "detailed"]
Difficulty = Literal["Easy", "Medium", "Hard"]


class WorkspaceCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=255)
    class_level: Literal[10, 12]
    subject: str = Field(..., min_length=2, max_length=64)
    section: str = Field(default="A", min_length=1, max_length=32)


class WorkspaceStatusUpdate(BaseModel):
    status: WorkspaceStatus


class WorkspaceItemCreate(BaseModel):
    source_question_id: Optional[str] = None
    stem: Optional[str] = Field(default=None, min_length=3, max_length=4000)
    question_type: QuestionType = "mcq"
    options: Optional[list[str]] = None
    correct_option: Optional[int] = Field(default=None, ge=0, le=7)
    marks: Optional[int] = Field(default=None, ge=1, le=50)
    chapter: str = Field(default="General", min_length=1, max_length=128)
    topic: str = Field(default="General", min_length=1, max_length=128)
    difficulty: Difficulty = "Medium"


class WorkspaceItemUpdate(BaseModel):
    stem: Optional[str] = Field(default=None, min_length=3, max_length=4000)
    question_type: Optional[QuestionType] = None
    options: Optional[list[str]] = None
    correct_option: Optional[int] = Field(default=None, ge=0, le=7)
    marks: Optional[int] = Field(default=None, ge=1, le=50)
    chapter: Optional[str] = Field(default=None, min_length=1, max_length=128)
    topic: Optional[str] = Field(default=None, min_length=1, max_length=128)
    difficulty: Optional[Difficulty] = None
    order_index: Optional[int] = Field(default=None, ge=0)


class WorkspaceCommentCreate(BaseModel):
    body: str = Field(..., min_length=1, max_length=2000)


class WorkspaceMemberOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    user_name: str
    role: str
    joined_at: datetime


class WorkspaceItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    source_question_id: Optional[str] = None
    stem: str
    question_type: str
    options: Optional[list[str]] = None
    correct_option: Optional[int] = None
    marks: int
    chapter: str
    topic: str
    difficulty: str
    added_by_id: str
    added_by_name: str
    order_index: int
    created_at: datetime


class WorkspaceCommentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    author_id: str
    author_name: str
    body: str
    created_at: datetime


class WorkspaceSummaryOut(BaseModel):
    id: str
    title: str
    class_level: int
    subject: str
    section: str
    status: str
    created_by_id: str
    created_by_name: str
    member_count: int
    item_count: int
    total_marks: int
    is_member: bool
    updated_at: datetime


class WorkspaceDetailOut(BaseModel):
    id: str
    title: str
    class_level: int
    subject: str
    section: str
    status: str
    created_by_id: str
    created_by_name: str
    is_member: bool
    total_marks: int
    members: list[WorkspaceMemberOut]
    items: list[WorkspaceItemOut]
    comments: list[WorkspaceCommentOut]
    created_at: datetime
    updated_at: datetime
