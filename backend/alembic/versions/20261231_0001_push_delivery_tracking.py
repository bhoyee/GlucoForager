"""Push campaigns: per-phone tickets/receipts, delivered counts, scheduled sends.

Revision ID: 20261231_0001
Revises: 20261224_0001
"""

import sqlalchemy as sa
from alembic import op

revision = "20261231_0001"
down_revision = "20261224_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("admin_push_campaigns", sa.Column("scheduled_at", sa.DateTime(), nullable=True))
    op.create_index("ix_admin_push_campaigns_scheduled_at", "admin_push_campaigns", ["scheduled_at"])
    op.add_column("admin_push_sends", sa.Column("delivered_count", sa.Integer(), nullable=True))
    op.add_column("admin_push_sends", sa.Column("receipt_failed_count", sa.Integer(), nullable=True))
    op.add_column("admin_push_sends", sa.Column("receipts_checked_at", sa.DateTime(), nullable=True))
    op.add_column("admin_push_sends", sa.Column("test_email", sa.String(), nullable=True))
    op.create_table(
        "admin_push_tickets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("push_send_id", sa.Integer(), sa.ForeignKey("admin_push_sends.id", ondelete="CASCADE"), nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("push_token_id", sa.Integer(), sa.ForeignKey("push_tokens.id", ondelete="SET NULL"), nullable=True),
        sa.Column("platform", sa.String(), nullable=True),
        sa.Column("ticket_id", sa.String(), nullable=True),
        sa.Column("status", sa.String(), nullable=False),
        sa.Column("error", sa.String(), nullable=True),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=True),
        sa.Column("checked_at", sa.DateTime(), nullable=True),
    )
    for col in ("id", "push_send_id", "user_id", "push_token_id", "ticket_id", "status", "created_at"):
        op.create_index(f"ix_admin_push_tickets_{col}", "admin_push_tickets", [col])


def downgrade() -> None:
    op.drop_table("admin_push_tickets")
    op.drop_column("admin_push_sends", "test_email")
    op.drop_column("admin_push_sends", "receipts_checked_at")
    op.drop_column("admin_push_sends", "receipt_failed_count")
    op.drop_column("admin_push_sends", "delivered_count")
    op.drop_index("ix_admin_push_campaigns_scheduled_at", "admin_push_campaigns")
    op.drop_column("admin_push_campaigns", "scheduled_at")
