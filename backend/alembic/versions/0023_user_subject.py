"""Add nullable subject column to users and registration_requests (0023)."""

from alembic import op
import sqlalchemy as sa

revision = "0023"
down_revision = "0022"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("subject", sa.String(length=100), nullable=True))
    op.add_column("registration_requests", sa.Column("subject", sa.String(length=100), nullable=True))


def downgrade() -> None:
    op.drop_column("registration_requests", "subject")
    op.drop_column("users", "subject")
