"""email performance: per-recipient delivery, open and click records

Revision ID: 20261210_0001
Revises: 20261030_0001
Create Date: 2026-12-10
"""

from alembic import op
import sqlalchemy as sa


revision = "20261210_0001"
down_revision = "20261030_0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("admin_email_campaigns", sa.Column("blog_post_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_admin_email_campaigns_blog_post_id",
        "admin_email_campaigns",
        "blog_posts",
        ["blog_post_id"],
        ["id"],
        ondelete="SET NULL",
    )
    op.create_index("ix_admin_email_campaigns_blog_post_id", "admin_email_campaigns", ["blog_post_id"])

    op.create_table(
        "email_deliveries",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "campaign_id",
            sa.Integer(),
            sa.ForeignKey("admin_email_campaigns.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id", ondelete="SET NULL"), nullable=True),
        sa.Column("email", sa.String(), nullable=False),
        sa.Column("resend_email_id", sa.String(), nullable=True),
        sa.Column("sent_at", sa.DateTime(), nullable=True),
        sa.Column("delivered_at", sa.DateTime(), nullable=True),
        sa.Column("failed_at", sa.DateTime(), nullable=True),
        sa.Column("failure_reason", sa.String(), nullable=True),
        sa.Column("complained_at", sa.DateTime(), nullable=True),
        sa.Column("opened_at", sa.DateTime(), nullable=True),
        sa.Column("open_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("clicked_at", sa.DateTime(), nullable=True),
        sa.Column("click_count", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("unsubscribed_at", sa.DateTime(), nullable=True),
    )
    for column in ("id", "campaign_id", "user_id", "email", "resend_email_id", "sent_at"):
        op.create_index(f"ix_email_deliveries_{column}", "email_deliveries", [column])

    op.create_table(
        "email_delivery_clicks",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "delivery_id", sa.Integer(), sa.ForeignKey("email_deliveries.id", ondelete="CASCADE"), nullable=False
        ),
        sa.Column("url", sa.Text(), nullable=False),
        sa.Column("click_count", sa.Integer(), nullable=False, server_default="1"),
        sa.Column("first_clicked_at", sa.DateTime(), nullable=True),
        sa.UniqueConstraint("delivery_id", "url", name="uq_email_delivery_click_url"),
    )
    for column in ("id", "delivery_id"):
        op.create_index(f"ix_email_delivery_clicks_{column}", "email_delivery_clicks", [column])


def downgrade() -> None:
    op.drop_table("email_delivery_clicks")
    op.drop_table("email_deliveries")
    op.drop_index("ix_admin_email_campaigns_blog_post_id", table_name="admin_email_campaigns")
    op.drop_constraint("fk_admin_email_campaigns_blog_post_id", "admin_email_campaigns", type_="foreignkey")
    op.drop_column("admin_email_campaigns", "blog_post_id")
