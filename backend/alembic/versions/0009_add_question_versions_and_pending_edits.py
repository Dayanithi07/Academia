"""Add question version control and pending edit columns."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0009"
down_revision = "0008"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "questions",
        sa.Column("version", sa.Integer(), nullable=False, server_default="1"),
    )
    op.add_column(
        "questions",
        sa.Column("pending_edit", postgresql.JSONB(astext_type=sa.Text()), nullable=True),
    )
    op.add_column(
        "questions",
        sa.Column("edit_status", sa.String(16), nullable=False, server_default="None"),
    )
    op.add_column(
        "questions",
        sa.Column("edit_feedback", sa.Text(), nullable=True),
    )

    op.create_table(
        "question_versions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("question_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("paper_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("school_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("stem", sa.Text(), nullable=False),
        sa.Column("chapter", sa.String(100), nullable=False),
        sa.Column("topic", sa.String(100), nullable=False),
        sa.Column("marks", sa.Integer(), nullable=False),
        sa.Column("difficulty", sa.String(16), nullable=False),
        sa.Column("options", postgresql.ARRAY(sa.String()), nullable=True),
        sa.Column("correct_option", sa.Integer(), nullable=True),
        sa.Column("edited_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("approved_by_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("change_summary", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_index(
        "ix_question_versions_question_id",
        "question_versions",
        ["question_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_question_versions_question_id", table_name="question_versions")
    op.drop_table("question_versions")
    op.drop_column("questions", "edit_feedback")
    op.drop_column("questions", "edit_status")
    op.drop_column("questions", "pending_edit")
    op.drop_column("questions", "version")
