"""Per-exam question mark overrides."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0015"
down_revision = "0014"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("exams", sa.Column("question_marks", postgresql.JSONB, nullable=True))


def downgrade() -> None:
    op.drop_column("exams", "question_marks")
