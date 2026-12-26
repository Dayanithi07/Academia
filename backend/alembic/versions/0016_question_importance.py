"""Question-level importance flag and priority."""

from alembic import op
import sqlalchemy as sa

revision = "0016"
down_revision = "0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "questions",
        sa.Column("is_important", sa.Boolean(), nullable=False, server_default=sa.text("false")),
    )
    op.add_column("questions", sa.Column("importance", sa.String(8), nullable=True))
    op.create_check_constraint(
        "ck_questions_importance",
        "questions",
        "importance IS NULL OR importance IN ('High', 'Medium', 'Low')",
    )
    op.create_index(
        "ix_questions_school_important",
        "questions",
        ["school_id"],
        postgresql_where=sa.text("is_important"),
    )


def downgrade() -> None:
    op.drop_index("ix_questions_school_important", table_name="questions")
    op.drop_constraint("ck_questions_importance", "questions", type_="check")
    op.drop_column("questions", "importance")
    op.drop_column("questions", "is_important")
