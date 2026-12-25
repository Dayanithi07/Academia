"""Exam open/close window, per-attempt deadline, and integrity event log."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0011"
down_revision = "0010"
branch_labels = None
depends_on = None

RLS_SETTING = "current_setting('app.current_school_id', true)"


def upgrade() -> None:
    op.add_column("exams", sa.Column("opens_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("exams", sa.Column("closes_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column(
        "exams",
        sa.Column("violation_policy", sa.String(16), nullable=False, server_default="warn"),
    )
    op.add_column(
        "exams", sa.Column("max_violations", sa.Integer(), nullable=False, server_default="3")
    )
    op.create_check_constraint(
        "ck_exams_window", "exams", "closes_at IS NULL OR opens_at IS NULL OR closes_at > opens_at"
    )
    op.create_check_constraint(
        "ck_exams_violation_policy", "exams", "violation_policy IN ('warn', 'auto_submit')"
    )
    op.create_check_constraint(
        "ck_exams_max_violations", "exams", "max_violations BETWEEN 1 AND 10"
    )

    op.add_column(
        "exam_attempts", sa.Column("deadline_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column("exam_attempts", sa.Column("submit_reason", sa.String(16), nullable=True))
    op.add_column(
        "exam_attempts",
        sa.Column("violation_count", sa.Integer(), nullable=False, server_default="0"),
    )
    op.create_index(
        "ix_exam_attempts_open_deadline",
        "exam_attempts",
        ["deadline_at"],
        postgresql_where=sa.text("status = 'In Progress'"),
    )

    op.create_table(
        "attempt_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("school_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("exam_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("attempt_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("student_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("kind", sa.String(32), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_attempt_events_attempt", "attempt_events", ["attempt_id", "occurred_at"])
    op.create_index("ix_attempt_events_exam", "attempt_events", ["exam_id"])
    op.execute("ALTER TABLE attempt_events ENABLE ROW LEVEL SECURITY")
    op.execute("ALTER TABLE attempt_events FORCE ROW LEVEL SECURITY")
    op.execute(
        f"""
        CREATE POLICY rls_attempt_events_tenant_scoped ON attempt_events
            USING ({RLS_SETTING} IS NULL OR school_id = {RLS_SETTING}::uuid)
        """
    )


def downgrade() -> None:
    op.drop_table("attempt_events")
    op.drop_index("ix_exam_attempts_open_deadline", table_name="exam_attempts")
    op.drop_column("exam_attempts", "violation_count")
    op.drop_column("exam_attempts", "submit_reason")
    op.drop_column("exam_attempts", "deadline_at")
    op.drop_constraint("ck_exams_max_violations", "exams", type_="check")
    op.drop_constraint("ck_exams_violation_policy", "exams", type_="check")
    op.drop_constraint("ck_exams_window", "exams", type_="check")
    op.drop_column("exams", "max_violations")
    op.drop_column("exams", "violation_policy")
    op.drop_column("exams", "closes_at")
    op.drop_column("exams", "opens_at")
