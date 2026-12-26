"""Add shared teacher workspace tables with school-scoped RLS."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0017"
down_revision = "0016"
branch_labels = None
depends_on = None

RLS_SETTING = "current_setting('app.current_school_id', true)"
WORKSPACE_TABLES = (
    "teacher_workspaces",
    "workspace_members",
    "workspace_items",
    "workspace_comments",
)


def upgrade() -> None:
    op.create_table(
        "teacher_workspaces",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("school_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("title", sa.String(length=255), nullable=False),
        sa.Column("class_level", sa.Integer(), nullable=False),
        sa.Column("subject", sa.String(length=64), nullable=False),
        sa.Column("section", sa.String(length=32), nullable=False, server_default="A"),
        sa.Column("status", sa.String(length=32), nullable=False, server_default="Draft"),
        sa.Column("created_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("created_by_name", sa.String(length=255), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["school_id"], ["schools.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["created_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.CheckConstraint("class_level IN (10, 12)", name="ck_teacher_workspaces_class"),
        sa.CheckConstraint(
            "status IN ('Draft', 'Ready', 'Submitted', 'Archived')",
            name="ck_teacher_workspaces_status",
        ),
    )
    op.create_index("ix_teacher_workspaces_school_id", "teacher_workspaces", ["school_id"])

    op.create_table(
        "workspace_members",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("workspace_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("school_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("user_name", sa.String(length=255), nullable=False),
        sa.Column("role", sa.String(length=32), nullable=False, server_default="Editor"),
        sa.Column("joined_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["workspace_id"], ["teacher_workspaces.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["school_id"], ["schools.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.UniqueConstraint("workspace_id", "user_id", name="uq_workspace_member"),
        sa.CheckConstraint("role IN ('Owner', 'Editor')", name="ck_workspace_member_role"),
    )
    op.create_index("ix_workspace_members_workspace_id", "workspace_members", ["workspace_id"])
    op.create_index("ix_workspace_members_school_id", "workspace_members", ["school_id"])

    op.create_table(
        "workspace_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("workspace_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("school_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("source_question_id", postgresql.UUID(as_uuid=True), nullable=True),
        sa.Column("stem", sa.Text(), nullable=False),
        sa.Column("question_type", sa.String(length=16), nullable=False, server_default="mcq"),
        sa.Column("options", sa.JSON(), nullable=True),
        sa.Column("correct_option", sa.Integer(), nullable=True),
        sa.Column("marks", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("chapter", sa.String(length=128), nullable=False, server_default="General"),
        sa.Column("topic", sa.String(length=128), nullable=False, server_default="General"),
        sa.Column("difficulty", sa.String(length=16), nullable=False, server_default="Medium"),
        sa.Column("added_by_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("added_by_name", sa.String(length=255), nullable=False),
        sa.Column("order_index", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["workspace_id"], ["teacher_workspaces.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["school_id"], ["schools.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["source_question_id"], ["questions.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["added_by_id"], ["users.id"], ondelete="CASCADE"),
        sa.CheckConstraint("question_type IN ('mcq', 'short', 'detailed')", name="ck_workspace_item_type"),
        sa.CheckConstraint("marks >= 1 AND marks <= 50", name="ck_workspace_item_marks"),
        sa.CheckConstraint("difficulty IN ('Easy', 'Medium', 'Hard')", name="ck_workspace_item_difficulty"),
    )
    op.create_index("ix_workspace_items_workspace_id", "workspace_items", ["workspace_id"])
    op.create_index("ix_workspace_items_school_id", "workspace_items", ["school_id"])

    op.create_table(
        "workspace_comments",
        sa.Column("id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("workspace_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("school_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("author_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("author_name", sa.String(length=255), nullable=False),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.PrimaryKeyConstraint("id"),
        sa.ForeignKeyConstraint(["workspace_id"], ["teacher_workspaces.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["school_id"], ["schools.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["author_id"], ["users.id"], ondelete="CASCADE"),
    )
    op.create_index("ix_workspace_comments_workspace_id", "workspace_comments", ["workspace_id"])
    op.create_index("ix_workspace_comments_school_id", "workspace_comments", ["school_id"])

    for table in WORKSPACE_TABLES:
        op.execute(f"ALTER TABLE {table} ENABLE ROW LEVEL SECURITY")
        op.execute(f"ALTER TABLE {table} FORCE ROW LEVEL SECURITY")
        op.execute(
            f"""
            CREATE POLICY rls_{table}_tenant_scoped ON {table}
                USING ({RLS_SETTING} IS NULL OR school_id = {RLS_SETTING}::uuid)
            """
        )


def downgrade() -> None:
    for table in reversed(WORKSPACE_TABLES):
        op.execute(f"DROP POLICY IF EXISTS rls_{table}_tenant_scoped ON {table}")
        op.drop_table(table)
