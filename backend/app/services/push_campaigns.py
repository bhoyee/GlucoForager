"""Admin push campaigns: sending, delivery receipts and scheduled sends.

A send goes through two checks:
  1. Expo answers straight away with a ticket per phone: accepted, or refused (bad token,
     missing credentials...).
  2. A few minutes later Expo has a receipt per accepted ticket: whether Apple/Google took
     it (delivered) or not (e.g. DeviceNotRegistered, the app was uninstalled).
check_receipts() collects step 2 every few minutes, so admin shows real delivery."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from ..database import SessionLocal
from ..models.admin_push_campaign import AdminPushCampaign
from ..models.admin_push_send import AdminPushSend, AdminPushTicket
from ..models.push_token import PushToken
from ..models.user import User
from .expo_push_service import get_expo_receipts, send_expo_push_messages

logger = logging.getLogger(__name__)
_SCHEDULER: BackgroundScheduler | None = None

AUDIENCES = ("all", "free", "premium")
# Only these mean the phone itself is gone. Others (e.g. InvalidCredentials) are our own
# setup problems and must never switch off people's notifications.
DEAD_TOKEN_ERRORS = {"DeviceNotRegistered"}
RECEIPT_DELAY = timedelta(minutes=2)
RECEIPT_GIVE_UP = timedelta(hours=23)  # Expo keeps receipts for about a day


def token_query(db: Session, audience: str):
    query = (
        db.query(PushToken)
        .join(User, User.id == PushToken.user_id)
        .filter(PushToken.provider == "expo", PushToken.enabled.is_(True), User.deleted_at.is_(None))
    )
    if audience == "premium":
        query = query.filter(User.subscription_tier == "premium")
    elif audience == "free":
        query = query.filter(func.coalesce(User.subscription_tier, "free") != "premium")
    return query


def audience_counts(db: Session) -> dict:
    """Phones and people each audience would reach right now, split by platform."""
    out = {}
    for audience in AUDIENCES:
        rows = (
            token_query(db, audience)
            .with_entities(PushToken.platform, func.count(PushToken.id), func.count(func.distinct(PushToken.user_id)))
            .group_by(PushToken.platform)
            .all()
        )
        people = token_query(db, audience).with_entities(func.count(func.distinct(PushToken.user_id))).scalar() or 0
        by_platform = {str(p or "unknown"): int(n) for p, n, _ in rows}
        out[audience] = {"devices": sum(by_platform.values()), "people": int(people), "by_platform": by_platform}
    return out


def _disable_dead_token(db: Session, token_id: int | None, error: str | None) -> None:
    if token_id and error in DEAD_TOKEN_ERRORS:
        db.query(PushToken).filter(PushToken.id == token_id).update(
            {PushToken.enabled: False, PushToken.updated_at: datetime.utcnow()}, synchronize_session=False
        )


def run_send(send_id: int, only_user_id: int | None = None) -> None:
    """Send one AdminPushSend: to the campaign's audience, or only to one user (a test)."""
    db = SessionLocal()
    try:
        send_row = db.query(AdminPushSend).filter(AdminPushSend.id == send_id).first()
        if not send_row:
            return
        campaign = db.query(AdminPushCampaign).filter(AdminPushCampaign.id == send_row.campaign_id).first()
        if not campaign or campaign.deleted_at:
            send_row.status = "failed"
            send_row.error_summary = "Campaign missing."
            send_row.finished_at = datetime.utcnow()
            db.commit()
            return

        send_row.status = "sending"
        send_row.started_at = datetime.utcnow()
        db.commit()

        if only_user_id is not None:
            query = token_query(db, "all").filter(PushToken.user_id == only_user_id)
        else:
            query = token_query(db, campaign.audience)
        tokens = query.order_by(PushToken.id.asc()).all()
        send_row.total_tokens = len(tokens)
        db.commit()

        data = {"kind": "campaign", "campaign_id": campaign.id}
        if campaign.deeplink:
            data["deeplink"] = campaign.deeplink
        messages = [
            {"to": t.token, "sound": "default", "title": campaign.title, "body": campaign.body, "data": data}
            for t in tokens
        ]
        result = send_expo_push_messages(messages)

        now = datetime.utcnow()
        accepted = refused = 0
        errors: dict[str, int] = {}
        for t, ticket in zip(tokens, result.tickets):
            ok = ticket.get("status") == "ok"
            details = ticket.get("details") if isinstance(ticket.get("details"), dict) else {}
            error = None if ok else str(details.get("error") or "Refused")
            if ok:
                accepted += 1
            else:
                refused += 1
                errors[error] = errors.get(error, 0) + 1
                _disable_dead_token(db, t.id, error)
            db.add(
                AdminPushTicket(
                    push_send_id=send_row.id,
                    user_id=t.user_id,
                    push_token_id=t.id,
                    platform=t.platform,
                    ticket_id=ticket.get("id") if ok else None,
                    status="accepted" if ok else "failed",
                    error=error,
                    error_message=None if ok else str(ticket.get("message") or "")[:1000] or None,
                    created_at=now,
                )
            )
        send_row.success_count = accepted
        send_row.failure_count = refused
        send_row.delivered_count = 0
        send_row.receipt_failed_count = 0
        send_row.finished_at = now
        send_row.status = "sent" if accepted or not tokens else "failed"
        if not tokens:
            send_row.error_summary = "Nobody in this audience has notifications on."
        elif errors:
            send_row.error_summary = ", ".join(f"{k}: {v}" for k, v in sorted(errors.items(), key=lambda kv: -kv[1]))
        if not accepted:
            send_row.receipts_checked_at = now
        db.commit()
    except Exception as exc:  # noqa: BLE001
        logger.exception("Push campaign send failed send_id=%s", send_id)
        db.rollback()
        send_row = db.query(AdminPushSend).filter(AdminPushSend.id == send_id).first()
        if send_row:
            send_row.status = "failed"
            send_row.error_summary = f"Send job crashed: {exc}"[:1000]
            send_row.finished_at = datetime.utcnow()
            db.commit()
    finally:
        db.close()


def _refresh_counts(db: Session, send_ids: set[int], now: datetime) -> None:
    for send_id in send_ids:
        counts = dict(
            db.query(AdminPushTicket.status, func.count(AdminPushTicket.id))
            .filter(AdminPushTicket.push_send_id == send_id, AdminPushTicket.ticket_id.is_not(None))
            .group_by(AdminPushTicket.status)
            .all()
        )
        send_row = db.query(AdminPushSend).filter(AdminPushSend.id == send_id).first()
        if not send_row:
            continue
        send_row.delivered_count = int(counts.get("delivered", 0))
        send_row.receipt_failed_count = int(counts.get("failed", 0))
        if not counts.get("accepted"):
            send_row.receipts_checked_at = now


def check_receipts(db: Session) -> int:
    """Collect Expo receipts for accepted notifications. Returns how many were resolved."""
    now = datetime.utcnow()
    pending = (
        db.query(AdminPushTicket)
        .filter(
            AdminPushTicket.status == "accepted",
            AdminPushTicket.ticket_id.is_not(None),
            AdminPushTicket.created_at <= now - RECEIPT_DELAY,
        )
        .order_by(AdminPushTicket.id.asc())
        .limit(5000)
        .all()
    )
    if not pending:
        return 0
    receipts = get_expo_receipts([t.ticket_id for t in pending])
    resolved = 0
    touched: set[int] = set()
    for ticket in pending:
        receipt = receipts.get(ticket.ticket_id)
        if receipt is None:
            if ticket.created_at and ticket.created_at < now - RECEIPT_GIVE_UP:
                # Expo no longer has it; it was accepted, so count it as delivered.
                ticket.status, ticket.checked_at = "delivered", now
                touched.add(ticket.push_send_id)
            continue
        details = receipt.get("details") if isinstance(receipt.get("details"), dict) else {}
        if receipt.get("status") == "ok":
            ticket.status = "delivered"
        else:
            ticket.status = "failed"
            ticket.error = str(details.get("error") or "Not delivered")
            ticket.error_message = str(receipt.get("message") or "")[:1000] or None
            _disable_dead_token(db, ticket.push_token_id, ticket.error)
        ticket.checked_at = now
        resolved += 1
        touched.add(ticket.push_send_id)
    db.flush()  # the counts below read the statuses just set
    _refresh_counts(db, touched, now)
    db.commit()
    return resolved


def claim_due_campaigns(db: Session) -> list[int]:
    """Clear the schedule of every campaign now due and return their ids. Clearing it in
    the same statement means a campaign can never be picked up twice."""
    rows = db.execute(
        text(
            "UPDATE admin_push_campaigns SET scheduled_at = NULL, updated_at = :now "
            "WHERE scheduled_at IS NOT NULL AND scheduled_at <= :now AND deleted_at IS NULL "
            "AND status <> 'archived' RETURNING id"
        ),
        {"now": datetime.utcnow()},
    ).fetchall()
    db.commit()
    return [r[0] for r in rows]


def create_send(db: Session, campaign_id: int, mode: str, test_email: str | None = None) -> AdminPushSend:
    send_row = AdminPushSend(
        campaign_id=campaign_id, provider="expo", mode=mode, status="queued", queued_at=datetime.utcnow(),
        test_email=test_email,
    )
    db.add(send_row)
    db.commit()
    db.refresh(send_row)
    return send_row


def _tick() -> None:
    db = SessionLocal()
    try:
        for campaign_id in claim_due_campaigns(db):
            send_row = create_send(db, campaign_id, "scheduled")
            logger.info("Sending scheduled push campaign %s", campaign_id)
            run_send(send_row.id)
        check_receipts(db)
    except Exception:
        db.rollback()
        logger.exception("Push campaign scheduler run failed")
    finally:
        db.close()


def start_push_campaign_scheduler() -> None:
    global _SCHEDULER
    if _SCHEDULER:
        return
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(
        _tick, IntervalTrigger(minutes=1), id="push_campaigns", replace_existing=True, max_instances=1, coalesce=True
    )
    scheduler.start()
    _SCHEDULER = scheduler
    logger.info("Push campaign scheduler started")
