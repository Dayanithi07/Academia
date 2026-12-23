"""Add role column to registration_requests."""

from alembic import op
import sqlalchemy as sa

revision = "0007"
down_revision = "0006"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "registration_requests",
        sa.Column("role", sa.String(20), nullable=False, server_default="Student"),
    )


def downgrade() -> None:
    op.drop_column("registration_requests", "role")
