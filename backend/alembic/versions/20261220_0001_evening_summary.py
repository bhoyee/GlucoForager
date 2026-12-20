"""evening summary: user's UTC offset, opt-out and once-a-day marker

Revision ID: 20261220_0001
Revises: 20261212_0001
Create Date: 2026-12-20
"""

from alembic import op
import sqlalchemy as sa


revision = "20261220_0001"
down_revision = "20261212_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("utc_offset_minutes", sa.Integer(), nullable=True))
    op.add_column(
        "users",
        sa.Column("evening_summary_enabled", sa.Boolean(), nullable=False, server_default=sa.text("true")),
    )
    op.add_column("users", sa.Column("evening_summary_sent_on", sa.Date(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "evening_summary_sent_on")
    op.drop_column("users", "evening_summary_enabled")
    op.drop_column("users", "utc_offset_minutes")
