"""Open and click tracking for campaign emails (blog, newsletter, user email).

Done here rather than with Resend's own tracking because that applies to every email on
the domain, including password codes. Delivered/bounced still come from Resend's webhook."""

import hashlib
import hmac
import html as _html
import logging
import re
from datetime import datetime, timedelta
from typing import Callable
from urllib.parse import quote

from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..core.config import settings
from ..models.email_delivery import EmailDelivery, EmailDeliveryClick
from ..models.user import User

logger = logging.getLogger(__name__)

_LINK_RE = re.compile(r"""(<a\b[^>]*?\bhref\s*=\s*)(["'])(https?://.*?)\2""", re.IGNORECASE | re.DOTALL)
# An unsubscribe is credited to the latest email sent within this window.
UNSUBSCRIBE_WINDOW_DAYS = 60
NOT_ACCEPTED = "The email service did not accept it"


def _signature(purpose: str, delivery_id: int, url: str = "") -> str:
    message = f"email-{purpose}:{delivery_id}:{url}".encode("utf-8")
    return hmac.new(str(settings.secret_key).encode("utf-8"), message, hashlib.sha256).hexdigest()[:32]


def valid_open(delivery_id: int, sig: str) -> bool:
    return hmac.compare_digest(str(sig).encode("utf-8"), _signature("open", delivery_id).encode("utf-8"))


def valid_click(delivery_id: int, sig: str, url: str) -> bool:
    return hmac.compare_digest(str(sig).encode("utf-8"), _signature("click", delivery_id, url).encode("utf-8"))


def add_tracking(html_body: str, delivery_id: int) -> str:
    """Route links through our redirect and add the open pixel. Unsubscribe links are left
    alone so opting out never depends on tracking."""
    base = f"{settings.api_public_url.rstrip('/')}/api/e"

    def _wrap(match: re.Match) -> str:
        url = _html.unescape(match.group(3)).strip()
        if "/unsubscribe" in url:
            return match.group(0)
        tracked = f"{base}/c/{delivery_id}/{_signature('click', delivery_id, url)}?u={quote(url, safe='')}"
        return f"{match.group(1)}{match.group(2)}{_html.escape(tracked)}{match.group(2)}"

    tracked_html = _LINK_RE.sub(_wrap, html_body)
    pixel = (
        f'<img src="{base}/o/{delivery_id}/{_signature("open", delivery_id)}.gif" width="1" height="1" alt="" '
        'style="display:block; width:1px; height:1px; border:0;" />'
    )
    head, closing, tail = tracked_html.rpartition("</body>")
    return f"{head}{pixel}{closing}{tail}" if closing else f"{tracked_html}{pixel}"


def send_tracked(
    db: Session | None,
    *,
    campaign_id: int | None,
    email: str,
    send: Callable[[int | None], str | None],
) -> None:
    """Record the recipient, then call send(delivery_id), which returns Resend's id.
    If recording fails the email still goes out, untracked."""
    delivery_id: int | None = None
    if db is not None and campaign_id is not None:
        try:
            user = db.query(User.id).filter(func.lower(User.email) == email.lower()).first()
            delivery = EmailDelivery(
                campaign_id=campaign_id,
                user_id=user[0] if user else None,
                email=email.lower(),
                sent_at=datetime.utcnow(),
            )
            db.add(delivery)
            db.commit()
            delivery_id = delivery.id
        except Exception:
            db.rollback()
            logger.exception("Email tracking row failed campaign_id=%s", campaign_id)

    resend_id = send(delivery_id)

    if delivery_id is not None:
        result = (
            {"resend_email_id": resend_id}
            if resend_id
            else {"failed_at": datetime.utcnow(), "failure_reason": NOT_ACCEPTED}
        )
        try:
            db.query(EmailDelivery).filter(EmailDelivery.id == delivery_id).update(result)
            db.commit()
        except Exception:
            db.rollback()
            logger.exception("Email tracking id update failed delivery_id=%s", delivery_id)


def record_open(db: Session, delivery_id: int) -> None:
    now = datetime.utcnow()
    db.query(EmailDelivery).filter(EmailDelivery.id == delivery_id).update(
        {
            EmailDelivery.opened_at: func.coalesce(EmailDelivery.opened_at, now),
            EmailDelivery.open_count: EmailDelivery.open_count + 1,
        },
        synchronize_session=False,
    )
    db.commit()


def record_click(db: Session, delivery_id: int, url: str) -> None:
    now = datetime.utcnow()
    updated = (
        db.query(EmailDelivery)
        .filter(EmailDelivery.id == delivery_id)
        .update(
            {
                # Clicking means it was opened, even when images (the pixel) are blocked.
                EmailDelivery.opened_at: func.coalesce(EmailDelivery.opened_at, now),
                EmailDelivery.clicked_at: func.coalesce(EmailDelivery.clicked_at, now),
                EmailDelivery.click_count: EmailDelivery.click_count + 1,
            },
            synchronize_session=False,
        )
    )
    db.commit()
    if not updated:
        return

    link = db.query(EmailDeliveryClick).filter(
        EmailDeliveryClick.delivery_id == delivery_id, EmailDeliveryClick.url == url
    )
    bump = {EmailDeliveryClick.click_count: EmailDeliveryClick.click_count + 1}
    if not link.update(bump, synchronize_session=False):
        try:
            db.add(EmailDeliveryClick(delivery_id=delivery_id, url=url, click_count=1, first_clicked_at=now))
            db.commit()
            return
        except IntegrityError:  # the same link clicked twice at once
            db.rollback()
            link.update(bump, synchronize_session=False)
    db.commit()


def record_resend_event(db: Session, resend_email_id: str, event_type: str, data: dict) -> bool:
    """Apply a delivered/bounced/complained webhook. Returns False if it isn't a campaign email."""
    delivery = db.query(EmailDelivery).filter(EmailDelivery.resend_email_id == resend_email_id).first()
    if not delivery:
        return False
    now = datetime.utcnow()
    if event_type == "email.delivered":
        delivery.delivered_at = delivery.delivered_at or now
    elif event_type == "email.complained":
        delivery.complained_at = delivery.complained_at or now
    elif event_type in {"email.bounced", "email.failed", "email.suppressed"}:
        outcome = event_type.split(".", 1)[1]
        detail = data.get("bounce" if outcome == "bounced" else outcome)
        detail = detail if isinstance(detail, dict) else {}
        delivery.failed_at = delivery.failed_at or now
        delivery.failure_reason = str(detail.get("message") or detail.get("reason") or outcome.capitalize())[:300]
    db.commit()
    return True


def record_unsubscribe(db: Session, email: str) -> None:
    """Credit an unsubscribe to the last campaign email that address received. Best effort."""
    try:
        since = datetime.utcnow() - timedelta(days=UNSUBSCRIBE_WINDOW_DAYS)
        delivery = (
            db.query(EmailDelivery)
            .filter(EmailDelivery.email == (email or "").strip().lower(), EmailDelivery.sent_at >= since)
            .order_by(EmailDelivery.sent_at.desc(), EmailDelivery.id.desc())
            .first()
        )
        if delivery and not delivery.unsubscribed_at:
            delivery.unsubscribed_at = datetime.utcnow()
            db.commit()
    except Exception:
        db.rollback()
        logger.exception("Recording an email unsubscribe failed")
