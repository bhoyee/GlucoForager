"""user_active_days: one row per user per day they used the app (for retention), backfilled

Revision ID: 20261223_0001
Revises: 20261221_0001
Create Date: 2026-12-23
"""

from alembic import op
import sqlalchemy as sa


revision = "20261223_0001"
down_revision = "20261221_0001"
branch_labels = None
depends_on = None

# Every table that records something a user did, with when it happened.
_SOURCES = [
    ("users", "id", "created_at"),
    ("users", "id", "last_active_at"),
    ("meal_log_entries", "user_id", "created_at"),
    ("glucose_readings", "user_id", "created_at"),
    ("ai_requests", "user_id", "created_at"),
    ("recipe_history", "user_id", "created_at"),
    ("favorites", "user_id", "created_at"),
    ("user_activity_events", "user_id", "created_at"),
]


def upgrade() -> None:
    op.create_table(
        "user_active_days",
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("day", sa.Date(), primary_key=True),
    )
    op.create_index("ix_user_active_days_day", "user_active_days", ["day"])
    union = " UNION ".join(
        f"SELECT {uid} AS user_id, CAST({ts} AS DATE) AS day FROM {table} WHERE {ts} IS NOT NULL AND {uid} IS NOT NULL"
        for table, uid, ts in _SOURCES
    )
    op.execute(
        "INSERT INTO user_active_days (user_id, day) "
        f"SELECT s.user_id, s.day FROM ({union}) s JOIN users u ON u.id = s.user_id "
        "ON CONFLICT DO NOTHING"
    )


def downgrade() -> None:
    op.drop_index("ix_user_active_days_day", table_name="user_active_days")
    op.drop_table("user_active_days")
