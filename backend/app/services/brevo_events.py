"""Delivered/bounced/complained results for campaign emails sent through Brevo.

Opens and clicks come from our own links (email_tracking.py); these are the outcomes only
the provider knows. They arrive by webhook, and backfill() pulls them from Brevo's API for
emails sent before the webhook was set up."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

import httpx
from sqlalchemy.orm import Session

from ..core.config import settings
from ..models.email_delivery import EmailDelivery

logger = logging.getLogger(__name__)

EVENTS_URL = "https://api.brevo.com/v3/smtp/statistics/events"
# Webhook names and the API's statistics names, mapped to one outcome.
DELIVERED = {"delivered"}
FAILED = {"hard_bounce", "hardbounces", "invalid_email", "invalid", "blocked", "error"}
TEMPORARY = {"soft_bounce", "softbounces"}
COMPLAINED = {"spam", "complaint", "complaints"}
# A soft bounce is shown as failed until Brevo's retry delivers it.
TEMPORARY_PREFIX = "Temporary: "


def _parse_when(value) -> datetime:
    try:
        when = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
        if when.tzinfo:
            when = when.astimezone(timezone.utc).replace(tzinfo=None)
        return when
    except (TypeError, ValueError):
        return datetime.utcnow()


def apply_event(db: Session, message_id: str, event: str, reason: str | None = None, when=None) -> bool:
    """Record one Brevo event on the campaign email it belongs to. False if it isn't one."""
    kind = str(event or "").strip().lower()
    if not message_id or kind not in DELIVERED | FAILED | TEMPORARY | COMPLAINED:
        return False
    message_id = str(message_id).strip()
    if not message_id.startswith("<"):
        message_id = f"<{message_id}>"
    delivery = db.query(EmailDelivery).filter(EmailDelivery.resend_email_id == message_id).first()
    if not delivery:
        return False
    at = _parse_when(when) if when else datetime.utcnow()
    reason = " ".join(str(reason or "").split())
    if kind in DELIVERED:
        delivery.delivered_at = delivery.delivered_at or at
        if delivery.failed_at and str(delivery.failure_reason or "").startswith(TEMPORARY_PREFIX):
            delivery.failed_at = None
            delivery.failure_reason = None
    elif kind in COMPLAINED:
        delivery.complained_at = delivery.complained_at or at
    elif kind in FAILED:
        delivery.failed_at = delivery.failed_at or at
        delivery.failure_reason = (reason or "Bounced")[:300]
    elif not delivery.delivered_at and not delivery.failed_at:
        delivery.failed_at = at
        delivery.failure_reason = (TEMPORARY_PREFIX + (reason or "Soft bounce"))[:300]
    db.commit()
    return True


def apply_webhook(db: Session, payload) -> int:
    """A webhook body: one event, or a list of them when Brevo batches. Returns how many applied."""
    events = payload if isinstance(payload, list) else [payload]
    applied = 0
    for item in events:
        if not isinstance(item, dict):
            continue
        message_id = item.get("message-id") or item.get("messageId")
        applied += int(apply_event(db, message_id, item.get("event"), item.get("reason"), item.get("date")))
    return applied


def backfill(db: Session, start_date: str, end_date: str) -> int:
    """Apply Brevo's recorded events for a date range (YYYY-MM-DD, at most 30 days apart)."""
    applied = offset = 0
    # Oldest first, so a soft bounce followed by a delivery ends as delivered.
    while True:
        response = httpx.get(
            EVENTS_URL,
            headers={"api-key": settings.brevo_api_key or "", "accept": "application/json"},
            params={"startDate": start_date, "endDate": end_date, "limit": 2500, "offset": offset, "sort": "asc"},
            timeout=30,
        )
        response.raise_for_status()
        events = response.json().get("events") or []
        for e in events:
            applied += int(apply_event(db, e.get("messageId"), e.get("event"), e.get("reason"), e.get("date")))
        if len(events) < 2500:
            return applied
        offset += 2500
