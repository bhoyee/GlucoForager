from datetime import datetime

from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, Text, UniqueConstraint

from ..database import Base


class EmailDelivery(Base):
    """One row per person per campaign email (blog, newsletter, user email), so admins can
    see who received, opened and clicked it. Test sends and automatic emails (welcome,
    password codes) are never recorded here."""

    __tablename__ = "email_deliveries"

    id = Column(Integer, primary_key=True, index=True)
    campaign_id = Column(
        Integer, ForeignKey("admin_email_campaigns.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True, index=True)
    # Snapshotted at send time, like DunningEmailLog.email.
    email = Column(String, nullable=False, index=True)
    # Join key for Resend's delivered/bounced webhooks. Null if Resend didn't accept it.
    resend_email_id = Column(String, nullable=True, index=True)
    # Null while waiting for a daily batch (see services/campaign_queue.py).
    sent_at = Column(DateTime, nullable=True, index=True)

    delivered_at = Column(DateTime, nullable=True)
    failed_at = Column(DateTime, nullable=True)  # bounced, suppressed or failed at Resend
    failure_reason = Column(String, nullable=True)
    complained_at = Column(DateTime, nullable=True)

    opened_at = Column(DateTime, nullable=True)
    open_count = Column(Integer, nullable=False, default=0, server_default="0")
    clicked_at = Column(DateTime, nullable=True)
    click_count = Column(Integer, nullable=False, default=0, server_default="0")
    unsubscribed_at = Column(DateTime, nullable=True)


class EmailDeliveryClick(Base):
    """Which links a recipient clicked, one row per link."""

    __tablename__ = "email_delivery_clicks"
    __table_args__ = (UniqueConstraint("delivery_id", "url", name="uq_email_delivery_click_url"),)

    id = Column(Integer, primary_key=True, index=True)
    delivery_id = Column(Integer, ForeignKey("email_deliveries.id", ondelete="CASCADE"), nullable=False, index=True)
    url = Column(Text, nullable=False)
    click_count = Column(Integer, nullable=False, default=1, server_default="1")
    first_clicked_at = Column(DateTime, default=datetime.utcnow)
