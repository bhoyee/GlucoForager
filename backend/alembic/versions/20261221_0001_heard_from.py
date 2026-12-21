"""how did you hear about us: answer, free text for "Other", when answered

Revision ID: 20261221_0001
Revises: 20261220_0001
Create Date: 2026-12-21
"""

from alembic import op
import sqlalchemy as sa


revision = "20261221_0001"
down_revision = "20261220_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("users", sa.Column("heard_from", sa.String(length=20), nullable=True))
    op.add_column("users", sa.Column("heard_from_other", sa.String(length=120), nullable=True))
    op.add_column("users", sa.Column("heard_from_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "heard_from_at")
    op.drop_column("users", "heard_from_other")
    op.drop_column("users", "heard_from")
