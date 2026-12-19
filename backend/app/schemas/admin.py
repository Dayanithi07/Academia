from datetime import datetime
from uuid import UUID
from pydantic import BaseModel, EmailStr, Field


class SchoolCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    code: str = Field(..., min_length=2, max_length=32)
    board: str = Field(..., pattern="^(CBSE|ICSE)$")
    classes: list[int] = Field(..., min_length=1)


class SchoolUpdate(BaseModel):
    name: str | None = None
    board: str | None = Field(default=None, pattern="^(CBSE|ICSE)$")
    classes: list[int] | None = None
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


class UserCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=255)
    email: EmailStr
    school_id: UUID
    role: str = Field(..., pattern="^(Admin|HOD|Teacher|Student)$")
    password: str = Field(..., min_length=6)


class UserUpdate(BaseModel):
    name: str | None = None
    role: str | None = Field(default=None, pattern="^(Admin|HOD|Teacher|Student)$")
    status: str | None = Field(default=None, pattern="^(Active|Suspended)$")


class UserOut(BaseModel):
    id: UUID
    name: str
    email: str
    school_id: UUID
    school_name: str | None
    role: str
    status: str

    model_config = {"from_attributes": True}


class BulkImportRequest(BaseModel):
    csv_text: str


class ContentGrantCreate(BaseModel):
    source_school: str
    target_school: str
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
