"""Add Question.variant_of and 'Variant' duplicate resolution (F-8 Option A)."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0020"
down_revision = "0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "questions",
        sa.Column("variant_of", postgresql.UUID(as_uuid=True), nullable=True),
    )
    op.create_foreign_key(
        "fk_questions_variant_of",
        "questions",
        "questions",
        ["variant_of"],
        ["id"],
        ondelete="SET NULL",
    )
    op.drop_constraint("ck_duplicate_flags_resolution", "duplicate_flags", type_="check")
    op.create_check_constraint(
        "ck_duplicate_flags_resolution",
        "duplicate_flags",
        "resolution IN ('Pending', 'Retained', 'Flagged', 'TeacherReview', 'TeacherKept', 'Removed', 'Variant')",
    )


def downgrade() -> None:
    op.drop_constraint("ck_duplicate_flags_resolution", "duplicate_flags", type_="check")
    op.create_check_constraint(
        "ck_duplicate_flags_resolution",
        "duplicate_flags",
        "resolution IN ('Pending', 'Retained', 'Flagged', 'TeacherReview', 'TeacherKept', 'Removed')",
    )
    op.drop_constraint("fk_questions_variant_of", "questions", type_="foreignkey")
    op.drop_column("questions", "variant_of")
