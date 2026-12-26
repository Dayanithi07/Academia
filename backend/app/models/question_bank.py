"""Question bank model with pgvector embeddings."""

import uuid
from datetime import datetime
from typing import Optional

from pgvector.sqlalchemy import Vector
from sqlalchemy import (
    ARRAY,
    JSON,
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from app.db.database import Base


class Question(Base):
    __tablename__ = "questions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    paper_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    school_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    stem: Mapped[str] = mapped_column(Text, nullable=False)
    board: Mapped[str] = mapped_column(String(16), nullable=False)
    class_level: Mapped[int] = mapped_column(Integer, nullable=False)
    subject: Mapped[str] = mapped_column(String(100), nullable=False)
    chapter: Mapped[str] = mapped_column(String(100), nullable=False)
    topic: Mapped[str] = mapped_column(String(100), nullable=False)
    marks: Mapped[int] = mapped_column(Integer, nullable=False)
    difficulty: Mapped[str] = mapped_column(String(16), nullable=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    is_important: Mapped[bool] = mapped_column(
        Boolean, nullable=False, default=False, server_default="false"
    )
    importance: Mapped[Optional[str]] = mapped_column(String(8), nullable=True)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="Draft")
    version: Mapped[int] = mapped_column(
        Integer, nullable=False, default=1, server_default="1"
    )
    pending_edit: Mapped[Optional[dict]] = mapped_column(
        JSONB().with_variant(JSON(), "sqlite"), nullable=True
    )
    edit_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="None", server_default="None"
    )
    edit_feedback: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    options: Mapped[Optional[list[str]]] = mapped_column(ARRAY(String), nullable=True)
    correct_option: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    ai_explanation: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    source_page: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    variant_of: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), ForeignKey("questions.id", ondelete="SET NULL"), nullable=True
    )
    embedding: Mapped[Optional[list[float]]] = mapped_column(Vector(384), nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    __table_args__ = (
        CheckConstraint("board IN ('CBSE', 'ICSE')", name="ck_questions_board"),
        CheckConstraint("class_level IN (10, 12)", name="ck_questions_class_level"),
        CheckConstraint(
            "difficulty IN ('Easy', 'Medium', 'Hard')", name="ck_questions_difficulty"
        ),
        CheckConstraint(
            "importance IS NULL OR importance IN ('High', 'Medium', 'Low')",
            name="ck_questions_importance",
        ),
        CheckConstraint(
            "status IN ('Draft', 'Submitted', 'Approved', 'Rejected')",
            name="ck_questions_status",
        ),
        CheckConstraint(
            "confidence >= 0 AND confidence <= 1", name="ck_questions_confidence"
        ),
        CheckConstraint(
            "edit_status IN ('None', 'Pending', 'Rejected')",
            name="ck_questions_edit_status",
        ),
    )


class QuestionVersion(Base):
    __tablename__ = "question_versions"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    question_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    paper_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    school_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    version: Mapped[int] = mapped_column(Integer, nullable=False)
    stem: Mapped[str] = mapped_column(Text, nullable=False)
    chapter: Mapped[str] = mapped_column(String(100), nullable=False)
    topic: Mapped[str] = mapped_column(String(100), nullable=False)
    marks: Mapped[int] = mapped_column(Integer, nullable=False)
    difficulty: Mapped[str] = mapped_column(String(16), nullable=False)
    options: Mapped[Optional[list[str]]] = mapped_column(
        ARRAY(String).with_variant(JSON(), "sqlite"), nullable=True
    )
    correct_option: Mapped[Optional[int]] = mapped_column(Integer, nullable=True)
    edited_by_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    approved_by_id: Mapped[Optional[uuid.UUID]] = mapped_column(
        UUID(as_uuid=True), nullable=True
    )
    change_summary: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class Paper(Base):
    __tablename__ = "papers"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    school_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    uploaded_by_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    board: Mapped[str] = mapped_column(String(16), nullable=False)
    class_level: Mapped[int] = mapped_column(Integer, nullable=False)
    subject: Mapped[str] = mapped_column(String(100), nullable=False)
    chapter: Mapped[str] = mapped_column(String(100), nullable=False)
    topic: Mapped[Optional[str]] = mapped_column(String(100), nullable=True)
    resource_type: Mapped[str] = mapped_column(String(64), nullable=False)
    year: Mapped[str] = mapped_column(String(16), nullable=False)
    r2_key: Mapped[str] = mapped_column(String(512), nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(16), nullable=False, default="Draft")
    visibility: Mapped[str] = mapped_column(String(16), nullable=False, default="Private")
    admin_approval_status: Mapped[str] = mapped_column(
        String(16), nullable=False, default="None"
    )
    hod_feedback: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    __table_args__ = (
        CheckConstraint("board IN ('CBSE', 'ICSE')", name="ck_papers_board"),
        CheckConstraint("class_level IN (10, 12)", name="ck_papers_class_level"),
        CheckConstraint(
            "status IN ('Draft', 'Submitted', 'Approved', 'Rejected')",
            name="ck_papers_status",
        ),
        CheckConstraint(
            "visibility IN ('Private', 'Public')",
            name="ck_papers_visibility",
        ),
        CheckConstraint(
            "admin_approval_status IN ('None', 'Pending', 'Approved', 'Rejected')",
            name="ck_papers_admin_approval_status",
        ),
    )


class DuplicateFlag(Base):
    __tablename__ = "duplicate_flags"

    id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), primary_key=True, default=uuid.uuid4
    )
    school_id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), nullable=False)
    source_question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), nullable=False
    )
    candidate_question_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True), nullable=False
    )
    similarity_score: Mapped[float] = mapped_column(Float, nullable=False)
    resolution: Mapped[str] = mapped_column(
        String(24), nullable=False, default="Pending"
    )
    hod_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    teacher_note: Mapped[Optional[str]] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    __table_args__ = (
        CheckConstraint(
            "resolution IN ('Pending', 'Retained', 'Flagged', 'TeacherReview', 'TeacherKept', 'Removed', 'Variant')",
            name="ck_duplicate_flags_resolution",
        ),
    )
