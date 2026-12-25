"""Duplicate review workflow: TeacherReview/TeacherKept/Removed resolutions and notes."""

from alembic import op
import sqlalchemy as sa

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.drop_constraint("ck_duplicate_flags_resolution", "duplicate_flags", type_="check")
    op.alter_column(
        "duplicate_flags",
        "resolution",
        existing_type=sa.String(16),
        type_=sa.String(24),
        existing_nullable=False,
    )
    op.create_check_constraint(
        "ck_duplicate_flags_resolution",
        "duplicate_flags",
        "resolution IN ('Pending', 'Retained', 'Flagged', 'TeacherReview', 'TeacherKept', 'Removed')",
    )
    op.add_column("duplicate_flags", sa.Column("hod_note", sa.Text(), nullable=True))
    op.add_column("duplicate_flags", sa.Column("teacher_note", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("duplicate_flags", "teacher_note")
    op.drop_column("duplicate_flags", "hod_note")
    op.drop_constraint("ck_duplicate_flags_resolution", "duplicate_flags", type_="check")
    op.alter_column(
        "duplicate_flags",
        "resolution",
        existing_type=sa.String(24),
        type_=sa.String(16),
        existing_nullable=False,
    )
    op.create_check_constraint(
        "ck_duplicate_flags_resolution",
        "duplicate_flags",
        "resolution IN ('Pending', 'Retained', 'Flagged')",
    )
