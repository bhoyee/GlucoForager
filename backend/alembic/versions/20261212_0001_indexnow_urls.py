"""indexnow: pages already reported to Bing and other IndexNow search engines

Revision ID: 20261212_0001
Revises: 20261210_0001
Create Date: 2026-12-12
"""

from alembic import op
import sqlalchemy as sa


revision = "20261212_0001"
down_revision = "20261210_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "indexnow_urls",
        sa.Column("url", sa.String(), primary_key=True),
        sa.Column("last_modified", sa.DateTime(), nullable=True),
        sa.Column("submitted_at", sa.DateTime(), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("indexnow_urls")
