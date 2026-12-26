"""Add school_syllabus_entries table with tenant RLS for HOD syllabus framing."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0022"
down_revision = "0021"
branch_labels = None
depends_on = None

RLS_SCHOOL = "NULLIF(current_setting('app.current_school_id', true), '')"
RLS_BYPASS = "current_setting('app.rls_bypass', true) = 'on'"


def upgrade() -> None:
    op.create_table(
        "school_syllabus_entries",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column(
            "school_id",
            postgresql.UUID(as_uuid=True),
            sa.ForeignKey("schools.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("board", sa.String(length=64), nullable=False, server_default="CBSE"),
        sa.Column("class_level", sa.Integer(), nullable=False),
        sa.Column("subject", sa.String(length=100), nullable=False),
        sa.Column("chapter", sa.String(length=255), nullable=False),
        sa.Column("topic", sa.String(length=255), nullable=False),
        sa.Column("description", sa.Text(), nullable=False, server_default=""),
        sa.Column("keywords", postgresql.JSONB(astext_type=sa.Text()), nullable=False),
        sa.Column("created_by", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("class_level IN (10, 12)", name="ck_school_syllabus_class"),
        sa.UniqueConstraint(
            "school_id", "board", "class_level", "subject", "chapter", "topic",
            name="uq_school_syllabus_entry",
        ),
    )
    op.create_index("ix_school_syllabus_school_id", "school_syllabus_entries", ["school_id"])
    op.execute("ALTER TABLE school_syllabus_entries ENABLE ROW LEVEL SECURITY")
    expr = f"({RLS_BYPASS}) OR ({RLS_SCHOOL} IS NOT NULL AND school_id = {RLS_SCHOOL}::uuid)"
    op.execute(
        f"CREATE POLICY rls_school_syllabus_tenant_scoped ON school_syllabus_entries "
        f"USING ({expr}) WITH CHECK ({expr})"
    )
    op.execute(
        "DO $$ BEGIN "
        "IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'academia_app') THEN "
        "GRANT SELECT, INSERT, UPDATE, DELETE ON school_syllabus_entries TO academia_app; "
        "END IF; END $$;"
    )


def downgrade() -> None:
    op.execute("DROP POLICY IF EXISTS rls_school_syllabus_tenant_scoped ON school_syllabus_entries")
    op.drop_index("ix_school_syllabus_school_id", table_name="school_syllabus_entries")
    op.drop_table("school_syllabus_entries")
