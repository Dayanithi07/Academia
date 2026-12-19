"""Initial schema: multi-tenant tables, pgvector, indexes, and RLS policies.

Creates the schools, users, questions, exams, exam_attempts, audit_logs,
takedown_requests and content_grants tables, enables the pgvector extension,
adds an ivfflat index on Question.embedding, enforces a unique idempotency key
on exam attempts, makes audit_logs append-only via a trigger, and applies
PostgreSQL row-level security policies keyed on
current_setting('app.current_school_id', true). content_grants is a read-only
exception: SELECT is open to every tenant while writes stay school-scoped.

Revision ID: 0001
Revises:
Create Date: 2026-12-19 09:21:00.000000
"""

from alembic import op
import sqlalchemy as sa
from pgvector.sqlalchemy import Vector
from sqlalchemy.dialects import postgresql

# revision identifiers, used by Alembic.
revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

RLS_SETTING = "current_setting('app.current_school_id', true)"

# (table, school-scoped column, cast target for the setting comparison)
TENANT_TABLES = [
    ("schools", "id", "uuid"),
    ("users", "school_id", "uuid"),
    ("questions", "school_id", "uuid"),
    ("exams", "school_id", "uuid"),
    ("exam_attempts", "school_id", "uuid"),
    ("takedown_requests", "source_school", "text"),
    ("audit_logs", "school", "text"),
]


def upgrade() -> None:
    # --- extensions -------------------------------------------------------
    op.execute("CREATE EXTENSION IF NOT EXISTS vector")

    # --- schools ----------------------------------------------------------
    op.create_table(
        "schools",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("code", sa.String(length=32), nullable=False),
        sa.Column("board", sa.String(length=16), nullable=False),
        sa.Column(
            "classes",
            postgresql.ARRAY(sa.Integer()),
            nullable=False,
            server_default=sa.text("'{}'::integer[]"),
        ),
        sa.Column("students", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="Active"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_schools"),
        sa.UniqueConstraint("code", name="uq_schools_code"),
        sa.CheckConstraint("board IN ('CBSE', 'ICSE')", name="ck_schools_board"),
        sa.CheckConstraint("status IN ('Active', 'Inactive')", name="ck_schools_status"),
    )

    # --- users ------------------------------------------------------------
    op.create_table(
        "users",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column(
            "school_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("school_name", sa.String(length=255), nullable=True),
        sa.Column("role", sa.String(length=32), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="Active"),
        sa.Column("last_login", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_users"),
        sa.UniqueConstraint("email", name="uq_users_email"),
        sa.CheckConstraint("role IN ('Admin', 'HOD', 'Teacher', 'Student')", name="ck_users_role"),
        sa.CheckConstraint("status IN ('Active', 'Suspended')", name="ck_users_status"),
    )

    # --- questions --------------------------------------------------------
    op.create_table(
        "questions",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("paper_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "school_id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
        ),
        sa.Column("stem", sa.Text(), nullable=False),
        sa.Column("board", sa.String(length=16), nullable=False),
        sa.Column("class_level", sa.Integer(), nullable=False),
        sa.Column("subject", sa.String(length=100), nullable=False),
        sa.Column("chapter", sa.String(length=100), nullable=False),
        sa.Column("topic", sa.String(length=100), nullable=False),
        sa.Column("marks", sa.Integer(), nullable=False),
        sa.Column("difficulty", sa.String(length=16), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=False, server_default="0.0"),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="Draft"),
        sa.Column("options", postgresql.ARRAY(sa.String()), nullable=True),
        sa.Column("ai_explanation", sa.Text(), nullable=True),
        sa.Column("embedding", Vector(384), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_questions"),
        sa.CheckConstraint("board IN ('CBSE', 'ICSE')", name="ck_questions_board"),
        sa.CheckConstraint("class_level IN (10, 12)", name="ck_questions_class_level"),
        sa.CheckConstraint("difficulty IN ('Easy', 'Medium', 'Hard')", name="ck_questions_difficulty"),
        sa.CheckConstraint("status IN ('Draft', 'Submitted', 'Approved', 'Rejected')", name="ck_questions_status"),
        sa.CheckConstraint("confidence >= 0 AND confidence <= 1", name="ck_questions_confidence"),
    )

    # --- exams ------------------------------------------------------------
    op.create_table(
        "exams",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column(
            "school_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("class_level", sa.Integer(), nullable=False),
        sa.Column("subject", sa.String(length=100), nullable=False),
        sa.Column("duration_minutes", sa.Integer(), nullable=False),
        sa.Column("total_marks", sa.Integer(), nullable=False),
        sa.Column("active_takers", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="Scheduled"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_exams"),
        sa.CheckConstraint("class_level IN (10, 12)", name="ck_exams_class_level"),
        sa.CheckConstraint("status IN ('Scheduled', 'Live', 'Completed')", name="ck_exams_status"),
    )

    # --- exam attempts ----------------------------------------------------
    op.create_table(
        "exam_attempts",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column(
            "exam_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("exams.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("student_name", sa.String(length=255), nullable=False),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("submitted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("score", sa.Float(), nullable=True),
        sa.Column("max_score", sa.Float(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("idempotency_key", sa.String(length=255), nullable=False),
        sa.Column(
            "school_id",
            postgresql.UUID(as_uuid=True),
            nullable=False,
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_exam_attempts"),
        sa.UniqueConstraint("idempotency_key", name="uq_exam_attempts_idempotency_key"),
        sa.CheckConstraint("status IN ('In Progress', 'Submitted', 'Evaluated')", name="ck_exam_attempts_status"),
    )

    # --- audit log (append-only) ------------------------------------------
    op.create_table(
        "audit_logs",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("timestamp", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("date", sa.Date(), nullable=False),
        sa.Column("actor", sa.String(length=255), nullable=False),
        sa.Column("actor_role", sa.String(length=32), nullable=False),
        sa.Column("school", sa.String(length=255), nullable=False),
        sa.Column("action", sa.String(length=64), nullable=False),
        sa.Column("target_resource", sa.Text(), nullable=False),
        sa.Column("ip_address", sa.String(length=64), nullable=False),
        sa.Column("http_status", sa.String(length=16), nullable=False),
        sa.Column("is_error", sa.Boolean(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_audit_logs"),
    )

    # --- governance: takedown requests -----------------------------------
    op.create_table(
        "takedown_requests",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("short_title", sa.String(length=255), nullable=False),
        sa.Column("source_school", sa.String(length=255), nullable=False),
        sa.Column("uploader", sa.String(length=255), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False, server_default="Pending"),
        sa.Column("reported_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_takedown_requests"),
        sa.CheckConstraint("status IN ('Pending', 'Approved', 'Dismissed')", name="ck_takedown_requests_status"),
    )

    # --- governance: content grants --------------------------------------
    op.create_table(
        "content_grants",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_school", sa.String(length=255), nullable=False),
        sa.Column("target_school", sa.String(length=255), nullable=False),
        sa.Column("resource_title", sa.String(length=255), nullable=False),
        sa.Column("granted_by", sa.String(length=255), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("id", name="pk_content_grants"),
    )

    # --- indexes ----------------------------------------------------------
    op.create_index("ix_users_school_id", "users", ["school_id"])
    op.create_index("ix_questions_school_id", "questions", ["school_id"])
    op.create_index("ix_questions_paper_id", "questions", ["paper_id"])
    op.execute(
        "CREATE INDEX ix_questions_embedding ON questions USING ivfflat "
        "(embedding vector_cosine_ops)"
    )
    op.create_index("ix_exams_school_id", "exams", ["school_id"])
    op.create_index("ix_exam_attempts_exam_id", "exam_attempts", ["exam_id"])
    op.create_index("ix_exam_attempts_student_id", "exam_attempts", ["student_id"])
    op.create_index("ix_audit_logs_school", "audit_logs", ["school"])
    op.create_index("ix_takedown_requests_source_school", "takedown_requests", ["source_school"])

    # --- row-level security ----------------------------------------------
    for table, column, cast_type in TENANT_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"""
            CREATE POLICY rls_{table}_tenant_scoped ON {table}
                USING ({RLS_SETTING} IS NULL
                    OR {column} = {RLS_SETTING}::{cast_type})
            """
        )

    # content_grants: read-only exception — SELECT open to every tenant,
    # writes remain school-scoped on source or target school.
    op.execute("ALTER TABLE content_grants ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE content_grants FORCE ROW LEVEL SECURITY")
    op.execute(
        "CREATE POLICY rls_content_grants_read_all ON content_grants FOR SELECT USING (true)"
    )
    op.execute(
        f"""
        CREATE POLICY rls_content_grants_tenant_write ON content_grants
            FOR ALL
            USING (
                {RLS_SETTING} IS NULL
                OR source_school = {RLS_SETTING}::text
                OR target_school = {RLS_SETTING}::text
            )
            WITH CHECK (
                {RLS_SETTING} IS NULL
                OR source_school = {RLS_SETTING}::text
                OR target_school = {RLS_SETTING}::text
            )
        """
    )

    # --- audit log: append-only enforcement -------------------------------
    op.execute(
        """
        CREATE OR REPLACE FUNCTION prevent_audit_log_modification()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            RAISE EXCEPTION 'audit_logs is append-only: UPDATE and DELETE are prohibited';
        END;
        $$
        """
    )
    op.execute(
        """
        CREATE TRIGGER audit_log_append_only_trigger
            BEFORE UPDATE OR DELETE ON audit_logs
            FOR EACH ROW
            EXECUTE FUNCTION prevent_audit_log_modification()
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS audit_log_append_only_trigger ON audit_logs")
    op.execute("DROP FUNCTION IF EXISTS prevent_audit_log_modification()")

    op.drop_table("content_grants")
    op.drop_table("takedown_requests")
    op.drop_table("audit_logs")
    op.drop_table("exam_attempts")
    op.drop_table("exams")
    op.drop_table("questions")
    op.drop_table("users")
    op.drop_table("schools")

    op.execute("DROP EXTENSION IF EXISTS vector")
