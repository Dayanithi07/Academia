"""Remember which questions were picked for an exam."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0005"
down_revision = "0004"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("exams", sa.Column("question_ids", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("exams", "question_ids")
