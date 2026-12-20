"""Keep submitted answers so results can be reviewed."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0004"
down_revision = "0003"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("exam_attempts", sa.Column("answers", postgresql.JSONB(), nullable=True))


def downgrade() -> None:
    op.drop_column("exam_attempts", "answers")
