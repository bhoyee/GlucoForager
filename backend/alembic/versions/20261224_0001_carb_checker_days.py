"""carb_checker_days: daily counts for the free website carb checker

Revision ID: 20261224_0001
Revises: 20261223_0001
Create Date: 2026-12-24
"""

from alembic import op
import sqlalchemy as sa


revision = "20261224_0001"
down_revision = "20261223_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "carb_checker_days",
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("checks", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("ai_calls", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("limited", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("app_clicks", sa.Integer(), nullable=False, server_default="0"),
    )


def downgrade() -> None:
    op.drop_table("carb_checker_days")
