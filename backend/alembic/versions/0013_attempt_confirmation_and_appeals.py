"""Student result confirmation and re-evaluation appeal fields on exam attempts."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0013"
down_revision = "0012"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "exam_attempts",
        sa.Column("student_confirmed", sa.Boolean(), nullable=False, server_default="false"),
    )
    op.add_column(
        "exam_attempts",
        sa.Column("student_confirmed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "exam_attempts",
        sa.Column("appeal_status", sa.String(24), nullable=False, server_default="None"),
    )
    op.add_column(
        "exam_attempts",
        sa.Column("appeal_question_ids", postgresql.JSONB, nullable=True),
    )
    op.add_column(
        "exam_attempts",
        sa.Column("appeal_reason", sa.Text(), nullable=True),
    )
    op.add_column(
        "exam_attempts",
        sa.Column("appealed_at", sa.DateTime(timezone=True), nullable=True),
    )


def downgrade() -> None:
    op.drop_column("exam_attempts", "appealed_at")
    op.drop_column("exam_attempts", "appeal_reason")
    op.drop_column("exam_attempts", "appeal_question_ids")
    op.drop_column("exam_attempts", "appeal_status")
    op.drop_column("exam_attempts", "student_confirmed_at")
    op.drop_column("exam_attempts", "student_confirmed")
