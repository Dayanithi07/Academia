"""Add student class_level/section eligibility and exam late_entry_minutes (EX-1)."""

from alembic import op
import sqlalchemy as sa

revision = "0021"
down_revision = "0020"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("class_level", sa.Integer(), nullable=True))
    op.add_column("users", sa.Column("section", sa.String(length=32), nullable=True))
    op.add_column("registration_requests", sa.Column("section", sa.String(length=32), nullable=True))
    op.add_column(
        "exams",
        sa.Column("section", sa.String(length=32), nullable=True, server_default="All"),
    )
    op.add_column(
        "exams",
        sa.Column("late_entry_minutes", sa.Integer(), nullable=True, server_default="10"),
    )


def downgrade() -> None:
    op.drop_column("exams", "late_entry_minutes")
    op.drop_column("exams", "section")
    op.drop_column("registration_requests", "section")
    op.drop_column("users", "section")
    op.drop_column("users", "class_level")
