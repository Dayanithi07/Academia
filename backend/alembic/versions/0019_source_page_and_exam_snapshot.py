"""Add source_page to questions and question_snapshots to exams (P1-7, P1-8)."""

from alembic import op
import sqlalchemy as sa

revision = "0019"
down_revision = "0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("questions", sa.Column("source_page", sa.Integer(), nullable=True))
    op.add_column("exams", sa.Column("question_snapshots", sa.JSON(), nullable=True))


def downgrade() -> None:
    op.drop_column("exams", "question_snapshots")
    op.drop_column("questions", "source_page")
