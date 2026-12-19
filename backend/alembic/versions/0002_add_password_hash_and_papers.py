"""Add users.password_hash, papers, and duplicate_flags tables."""

from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision: str = "0002"
down_revision: Union[str, Sequence[str], None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

RLS_SETTING = "current_setting('app.current_school_id', true)"


def upgrade() -> None:
    op.add_column(
        "users",
        sa.Column(
            "password_hash",
            sa.String(length=255),
            nullable=False,
            server_default="",
        ),
    )

    op.create_table(
        "papers",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("school_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("uploaded_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("board", sa.String(length=16), nullable=False),
        sa.Column("class_level", sa.Integer(), nullable=False),
        sa.Column("subject", sa.String(length=100), nullable=False),
        sa.Column("chapter", sa.String(length=100), nullable=False),
        sa.Column("topic", sa.String(length=100), nullable=True),
        sa.Column("resource_type", sa.String(length=64), nullable=False),
        sa.Column("year", sa.String(length=16), nullable=False),
        sa.Column("r2_key", sa.String(length=512), nullable=False),
        sa.Column("file_size_bytes", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="Draft"),
        sa.Column("hod_feedback", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_papers"),
        sa.CheckConstraint("board IN ('CBSE', 'ICSE')", name="ck_papers_board"),
        sa.CheckConstraint("class_level IN (10, 12)", name="ck_papers_class_level"),
        sa.CheckConstraint("status IN ('Draft', 'Submitted', 'Approved', 'Rejected')", name="ck_papers_status"),
    )
    op.execute("ALTER TABLE papers ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE papers FORCE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY rls_papers_tenant_scoped ON papers USING ({RLS_SETTING} IS NULL OR school_id = {RLS_SETTING}::uuid)"
    )

    op.create_table(
        "duplicate_flags",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("school_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_question_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("candidate_question_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("similarity_score", sa.Float(), nullable=False),
        sa.Column("resolution", sa.String(length=16), nullable=False, server_default="Pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_duplicate_flags"),
        sa.CheckConstraint("resolution IN ('Pending', 'Retained', 'Flagged')", name="ck_duplicate_flags_resolution"),
    )
    op.execute("ALTER TABLE duplicate_flags ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE duplicate_flags FORCE ROW LEVEL SECURITY")
    op.execute(
        f"CREATE POLICY rls_duplicate_flags_tenant_scoped ON duplicate_flags USING ({RLS_SETTING} IS NULL OR school_id = {RLS_SETTING}::uuid)"
    )


def downgrade() -> None:
    op.drop_table("duplicate_flags")
    op.drop_table("papers")
    op.drop_column("users", "password_hash")
