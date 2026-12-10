"""Sends blog, newsletter and user emails in daily batches.

Everyone is queued as an EmailDelivery with no sent_at, then emailed up to
CAMPAIGN_EMAILS_PER_DAY across all campaigns. The rest of the email provider's daily
allowance is left for password codes, welcome emails and other automatic messages."""

from __future__ import annotations

import logging
from datetime import datetime

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy import and_, desc, func, or_, text
from sqlalchemy.orm import Session

from ..core.config import settings
from ..database import SessionLocal, engine
from ..models.admin_email_campaign import AdminEmailCampaign
from ..models.blog_post import BlogPost
from ..models.email_delivery import EmailDelivery
from ..models.newsletter_signup import NewsletterSignup
from ..models.user import User
from .email_service import (
    EmailLimitReached,
    send_blog_post_newsletter_email,
    send_blog_post_to_user_email,
    send_newsletter_email,
)
from .email_tracking import NOT_ACCEPTED
from .newsletter_tokens import make_unsubscribe_token
from .user_email_tokens import make_dunning_unsubscribe_token

logger = logging.getLogger(__name__)
_SCHEDULER: BackgroundScheduler | None = None

# Never emailed by broadcasts, whatever list they're on.
# Empty by default; add addresses here or via EMAIL_BROADCAST_EXCLUDE.
EXCLUDED_BROADCAST_EMAILS: set[str] = set()
BROADCAST_LIMIT = 2000
SUBSCRIBER_KINDS = ("blog_newsletter", "newsletter")
BLOG_KINDS = ("blog_newsletter", "blog_all_users")
# Stop a run when the provider keeps refusing, rather than using up everyone's one attempt.
MAX_CONSECUTIVE_FAILURES = 3
_LOCK_ID = 7_210_001


def excluded_emails() -> set[str]:
    extra = {e.strip().lower() for e in (settings.email_broadcast_exclude or "").split(",") if e.strip()}
    return EXCLUDED_BROADCAST_EMAILS | extra


def newsletter_recipients(db: Session) -> list[tuple[int, str]]:
    excluded = excluded_emails()
    rows = (
        db.query(NewsletterSignup.id, NewsletterSignup.email)
        .filter(NewsletterSignup.status == "subscribed")
        .order_by(NewsletterSignup.id.asc())
        .limit(BROADCAST_LIMIT)
        .all()
    )
    return [(i, e.strip().lower()) for i, e in rows if e and e.strip().lower() not in excluded]


def _emailable_users(db: Session):
    return db.query(User.id, User.email).filter(
        User.email.is_not(None),
        User.deleted_at.is_(None),
        User.suspended_at.is_(None),
        User.dunning_opt_out.is_(False),
    )


def user_recipients(db: Session) -> list[tuple[int, str]]:
    """App users who can receive a broadcast: active accounts that haven't unsubscribed
    from marketing emails, minus the always-excluded list, one email per address."""
    excluded = excluded_emails()
    rows = _emailable_users(db).order_by(desc(User.created_at), desc(User.id)).limit(BROADCAST_LIMIT).all()
    seen: set[str] = set()
    out = []
    for user_id, email in rows:
        normalized = str(email or "").strip().lower()
        if not normalized or normalized in seen or normalized in excluded:
            continue
        seen.add(normalized)
        out.append((user_id, normalized))
    return out


def queue_campaign(db: Session, campaign: AdminEmailCampaign) -> int:
    """Save the campaign and queue its recipients in one transaction. Returns how many."""
    for_subscribers = campaign.kind in SUBSCRIBER_KINDS
    recipients = newsletter_recipients(db) if for_subscribers else user_recipients(db)
    campaign.sent_count = 0
    campaign.total_count = len(recipients)
    db.add(campaign)
    db.flush()

    if for_subscribers:
        # Subscribers who also have an account are linked to it, so their name shows.
        emails = [email for _, email in recipients]
        user_ids = {
            email: user_id
            for user_id, email in db.query(User.id, func.lower(User.email)).filter(func.lower(User.email).in_(emails))
        }
    else:
        user_ids = {email: user_id for user_id, email in recipients}
    db.add_all(
        EmailDelivery(campaign_id=campaign.id, user_id=user_ids.get(email), email=email, sent_at=None)
        for _, email in recipients
    )
    db.commit()
    return len(recipients)


def sent_today(db: Session) -> int:
    """Campaign emails sent since midnight UTC, when Resend's daily allowance resets."""
    midnight = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    return db.query(func.count(EmailDelivery.id)).filter(EmailDelivery.sent_at >= midnight).scalar() or 0


def waiting_query(db: Session):
    """Queued emails that can still go out: not for deleted campaigns or unpublished posts."""
    return (
        db.query(EmailDelivery)
        .join(AdminEmailCampaign, AdminEmailCampaign.id == EmailDelivery.campaign_id)
        .outerjoin(BlogPost, BlogPost.id == AdminEmailCampaign.blog_post_id)
        .filter(
            EmailDelivery.sent_at.is_(None),
            AdminEmailCampaign.deleted_at.is_(None),
            or_(
                AdminEmailCampaign.kind.not_in(BLOG_KINDS),
                and_(BlogPost.id.is_not(None), BlogPost.status == "published"),
            ),
        )
    )


def _sender(db: Session, campaign: AdminEmailCampaign, delivery: EmailDelivery):
    """A function that sends this email, or None if the person has opted out since it was queued."""
    if delivery.email in excluded_emails():
        return None
    site = settings.site_url.rstrip("/")
    if campaign.kind in SUBSCRIBER_KINDS:
        subscriber = (
            db.query(NewsletterSignup.id, NewsletterSignup.email)
            .filter(func.lower(NewsletterSignup.email) == delivery.email, NewsletterSignup.status == "subscribed")
            .first()
        )
        if not subscriber:
            return None
        unsubscribe_url = f"{site}/unsubscribe?token={make_unsubscribe_token(subscriber.id, subscriber.email)}"
    else:
        user = _emailable_users(db).filter(func.lower(User.email) == delivery.email).first()
        if not user:
            return None
        token = make_dunning_unsubscribe_token(user.id, user.email)
        unsubscribe_url = f"{site}/unsubscribe?type=dunning&token={token}"

    if campaign.kind in BLOG_KINDS:
        post = db.query(BlogPost).filter(BlogPost.id == campaign.blog_post_id).one()
        content = dict(
            post_title=post.title,
            post_excerpt=post.excerpt,
            post_url=f"{site}/blog/{post.slug}",
            image_url=post.image_url,
            post_content=post.content,
            author_name=post.author_name,
        )
        if campaign.kind == "blog_newsletter":
            return lambda: send_blog_post_newsletter_email(
                delivery.email, unsubscribe_url, delivery_id=delivery.id, **content
            )
        return lambda: send_blog_post_to_user_email(delivery.email, user.id, delivery_id=delivery.id, **content)

    from ..api.endpoints.admin_newsletter import _render_newsletter_html
    from ..api.endpoints.admin_user_email import _render_user_email_html

    render = _render_newsletter_html if campaign.kind == "newsletter" else _render_user_email_html
    html_body = render(
        campaign.subject, campaign.body, unsubscribe_url=unsubscribe_url, body_html=bool(campaign.body_html)
    )
    return lambda: send_newsletter_email(delivery.email, campaign.subject, html_body, delivery_id=delivery.id)


def _send_next(db: Session) -> bool | None:
    """Email the next person. True if sent, False if it failed, None if nobody is waiting."""
    while True:
        delivery = (
            waiting_query(db)
            # Subscribers asked for these emails, and there are few of them, so they go first.
            .order_by(AdminEmailCampaign.kind.in_(SUBSCRIBER_KINDS).desc(), EmailDelivery.id.asc())
            .first()
        )
        if not delivery:
            return None
        campaign = db.query(AdminEmailCampaign).filter(AdminEmailCampaign.id == delivery.campaign_id).one()
        try:
            send = _sender(db, campaign, delivery)
        except Exception:
            logger.exception("Campaign email could not be prepared delivery_id=%s", delivery.id)
            delivery.sent_at = delivery.failed_at = datetime.utcnow()
            delivery.failure_reason = "The email could not be prepared"
            db.commit()
            return False
        if send:
            break
        campaign.total_count = max(0, int(campaign.total_count or 0) - 1)
        db.delete(delivery)
        db.commit()

    # Marked before sending, so a crash or restart can never email the same person twice.
    delivery.sent_at = datetime.utcnow()
    db.commit()
    try:
        resend_id = send()
    except EmailLimitReached:
        delivery.sent_at = None
        db.commit()
        raise
    except Exception:
        logger.exception("Campaign email failed delivery_id=%s", delivery.id)
        resend_id = None
    delivery.resend_email_id = resend_id
    if resend_id:
        campaign.sent_count = int(campaign.sent_count or 0) + 1
    else:
        delivery.failed_at = datetime.utcnow()
        delivery.failure_reason = NOT_ACCEPTED
    db.commit()
    return bool(resend_id)


def send_waiting_emails() -> int:
    """Send queued campaign emails until today's limit is used or nobody is left."""
    with engine.connect() as lock:
        locked = lock.execute(text("SELECT pg_try_advisory_lock(:id)"), {"id": _LOCK_ID}).scalar()
        lock.commit()
        if not locked:
            return 0  # already running; that run picks up anything just queued
        db = SessionLocal()
        sent = failures = 0
        try:
            while sent_today(db) < settings.campaign_emails_per_day and failures < MAX_CONSECUTIVE_FAILURES:
                result = _send_next(db)
                if result is None:
                    break
                sent += int(result)
                failures = 0 if result else failures + 1
        except EmailLimitReached:
            logger.warning("Email provider's limit reached; remaining campaign emails stay queued")
        except Exception:
            logger.exception("Campaign email batch stopped early")
        finally:
            db.close()
            lock.rollback()
            lock.execute(text("SELECT pg_advisory_unlock(:id)"), {"id": _LOCK_ID})
            lock.commit()
    if sent:
        logger.info("Campaign email batch sent %s", sent)
    return sent


def start_campaign_queue_scheduler() -> None:
    """Continue unfinished campaigns from 13:00 UTC, when it is daytime in both the UK and
    the US. The repeats pick up after a restart; they do nothing once the limit is used."""
    global _SCHEDULER
    if _SCHEDULER:
        return
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(
        send_waiting_emails,
        CronTrigger(hour="13-20", minute="0,30", timezone="UTC"),
        id="campaign_email_queue",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
        misfire_grace_time=600,
    )
    scheduler.start()
    _SCHEDULER = scheduler
    logger.info("Campaign email queue scheduler started (%s a day)", settings.campaign_emails_per_day)
