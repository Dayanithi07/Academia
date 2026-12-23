"""Add visibility and admin_approval_status to papers."""

from alembic import op
import sqlalchemy as sa

revision = "0008"
down_revision = "0007"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "papers",
        sa.Column("visibility", sa.String(16), nullable=False, server_default="Private"),
    )
    op.add_column(
        "papers",
        sa.Column(
            "admin_approval_status",
            sa.String(16),
            nullable=False,
            server_default="None",
        ),
    )


def downgrade() -> None:
    op.drop_column("papers", "admin_approval_status")
    op.drop_column("papers", "visibility")
