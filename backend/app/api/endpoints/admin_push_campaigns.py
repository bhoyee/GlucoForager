from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import func
from sqlalchemy.orm import Session

from ..admin_dependencies import get_current_admin
from ...database import get_db
from ...models.admin_push_campaign import AdminPushCampaign
from ...models.admin_push_send import AdminPushSend, AdminPushTicket
from ...models.push_token import PushToken
from ...models.user import User
from ...services.push_campaigns import AUDIENCES, audience_counts, create_send, run_send, token_query


router = APIRouter(prefix="/admin/push-campaigns", tags=["admin-push-campaigns"])

# Screens the app can open from a notification (NOTIFICATION_SCREENS in Mobile-GApp/App.js).
DEEPLINKS = {
    "LogMeal": "Log a meal",
    "PhotoScan": "Snap a meal photo",
    "LogGlucose": "Log a glucose reading",
    "FoodLog": "Food log",
    "HomeMain": "Home",
    "Challenge": "Challenge",
    "WeeklyRecap": "Weekly recap",
}
MAX_SCHEDULE_AHEAD = timedelta(days=60)


class PushCampaignPayload(BaseModel):
    title: str = Field(..., min_length=1, max_length=80)
    body: str = Field(..., min_length=1, max_length=500)
    deeplink: str | None = Field(None, max_length=200)
    audience: str = Field("all", max_length=32)
    status: str = Field("draft", max_length=32)
    scheduled_at: datetime | None = None


class TestSendPayload(BaseModel):
    email: str = Field(..., min_length=3, max_length=320)


def _utc_iso(value: datetime | None) -> str | None:
    return f"{value.isoformat()}Z" if value else None


def _clean_audience(value: str) -> str:
    audience = (value or "all").strip().lower()
    if audience not in AUDIENCES:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unsupported audience.")
    return audience


def _clean_status(value: str) -> str:
    status_value = (value or "draft").strip().lower()
    if status_value not in {"draft", "archived"}:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unsupported status.")
    return status_value


def _clean_deeplink(value: str | None) -> str | None:
    link = (value or "").strip()
    if not link:
        return None
    if link not in DEEPLINKS:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Unknown screen to open.")
    return link


def _clean_schedule(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo:
        value = value.astimezone(timezone.utc).replace(tzinfo=None)
    now = datetime.utcnow()
    if value <= now + timedelta(minutes=1):
        raise HTTPException(status_code=422, detail="Pick a time at least a couple of minutes from now.")
    if value > now + MAX_SCHEDULE_AHEAD:
        raise HTTPException(status_code=422, detail="Pick a time within the next 60 days.")
    return value


def _get_campaign(db: Session, campaign_id: int) -> AdminPushCampaign:
    row = (
        db.query(AdminPushCampaign)
        .filter(AdminPushCampaign.id == campaign_id, AdminPushCampaign.deleted_at.is_(None))
        .first()
    )
    if not row:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    return row


def _send_item(row: AdminPushSend) -> dict:
    accepted = int(row.success_count or 0)
    delivered = int(row.delivered_count or 0)
    not_delivered = int(row.receipt_failed_count or 0)
    return {
        "id": row.id,
        "campaign_id": row.campaign_id,
        "mode": row.mode,
        "status": row.status,
        "test_email": row.test_email,
        "queued_at": _utc_iso(row.queued_at),
        "started_at": _utc_iso(row.started_at),
        "finished_at": _utc_iso(row.finished_at),
        "total": int(row.total_tokens or 0),
        "accepted": accepted,
        "refused": int(row.failure_count or 0),
        "delivered": delivered,
        "not_delivered": not_delivered,
        # Accepted by Expo but no receipt yet (usually only for a few minutes).
        "pending": max(0, accepted - delivered - not_delivered) if row.delivered_count is not None else None,
        # Sends from before delivery tracking existed only know what Expo accepted.
        "tracked": row.delivered_count is not None,
        "receipts_done": row.receipts_checked_at is not None,
        "error_summary": row.error_summary,
    }


def _state(row: AdminPushCampaign, latest: AdminPushSend | None) -> str:
    if row.status == "archived":
        return "archived"
    if latest and latest.status in {"queued", "sending"}:
        return "sending"
    if row.scheduled_at:
        return "scheduled"
    if latest:
        return "sent" if latest.status == "sent" else "failed"
    return "draft"


def _campaign_item(row: AdminPushCampaign, latest: AdminPushSend | None = None, sends: int = 0) -> dict:
    return {
        "id": row.id,
        "title": row.title,
        "body": row.body,
        "deeplink": row.deeplink,
        "audience": row.audience,
        "status": row.status,
        "state": _state(row, latest),
        "scheduled_at": _utc_iso(row.scheduled_at),
        "created_at": _utc_iso(row.created_at),
        "updated_at": _utc_iso(row.updated_at),
        "send_count": sends,
        "latest_send": _send_item(latest) if latest else None,
    }


def _real_sends(db: Session):
    return db.query(AdminPushSend).filter(AdminPushSend.mode != "test")


@router.get("")
def list_campaigns(
    db: Session = Depends(get_db),
    current_admin=Depends(get_current_admin),  # noqa: ARG001
):
    campaigns = (
        db.query(AdminPushCampaign)
        .filter(AdminPushCampaign.deleted_at.is_(None))
        .order_by(AdminPushCampaign.created_at.desc())
        .limit(200)
        .all()
    )
    ids = [c.id for c in campaigns]
    latest: dict[int, AdminPushSend] = {}
    counts: dict[int, int] = {}
    if ids:
        for send in _real_sends(db).filter(AdminPushSend.campaign_id.in_(ids)).order_by(AdminPushSend.queued_at.asc()):
            latest[send.campaign_id] = send
            counts[send.campaign_id] = counts.get(send.campaign_id, 0) + 1

    since = datetime.utcnow() - timedelta(days=30)
    totals = (
        _real_sends(db)
        .filter(AdminPushSend.queued_at >= since)
        .with_entities(
            func.count(AdminPushSend.id),
            func.coalesce(func.sum(AdminPushSend.success_count), 0),
            func.coalesce(func.sum(AdminPushSend.delivered_count), 0),
            func.coalesce(func.sum(AdminPushSend.receipt_failed_count), 0),
            func.coalesce(func.sum(AdminPushSend.failure_count), 0),
        )
        .first()
    )
    tokens = dict(
        db.query(PushToken.enabled, func.count(PushToken.id)).filter(PushToken.provider == "expo").group_by(PushToken.enabled)
    )
    return {
        "provider": "expo",
        "audiences": audience_counts(db),
        "deeplinks": [{"value": k, "label": v} for k, v in DEEPLINKS.items()],
        "devices": {"active": int(tokens.get(True, 0)), "switched_off": int(tokens.get(False, 0))},
        "last_30_days": {
            "sends": int(totals[0] or 0),
            "accepted": int(totals[1] or 0),
            "delivered": int(totals[2] or 0),
            "not_delivered": int(totals[3] or 0),
            "refused": int(totals[4] or 0),
        },
        "items": [_campaign_item(c, latest.get(c.id), counts.get(c.id, 0)) for c in campaigns],
    }


@router.post("")
def create_campaign(
    payload: PushCampaignPayload,
    db: Session = Depends(get_db),
    current_admin=Depends(get_current_admin),
):
    now = datetime.utcnow()
    row = AdminPushCampaign(
        title=payload.title.strip(),
        body=payload.body.strip(),
        deeplink=_clean_deeplink(payload.deeplink),
        audience=_clean_audience(payload.audience),
        status=_clean_status(payload.status),
        scheduled_at=_clean_schedule(payload.scheduled_at),
        created_by_admin_id=getattr(current_admin, "id", None),
        created_at=now,
        updated_at=now,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _campaign_item(row)


@router.put("/{campaign_id}")
def update_campaign(
    campaign_id: int,
    payload: PushCampaignPayload,
    db: Session = Depends(get_db),
    current_admin=Depends(get_current_admin),  # noqa: ARG001
):
    row = _get_campaign(db, campaign_id)
    row.title = payload.title.strip()
    row.body = payload.body.strip()
    row.deeplink = _clean_deeplink(payload.deeplink)
    row.audience = _clean_audience(payload.audience)
    row.status = _clean_status(payload.status)
    row.scheduled_at = _clean_schedule(payload.scheduled_at)
    row.updated_at = datetime.utcnow()
    db.commit()
    return _campaign_item(row)


@router.delete("/{campaign_id}")
def delete_campaign(
    campaign_id: int,
    db: Session = Depends(get_db),
    current_admin=Depends(get_current_admin),  # noqa: ARG001
):
    row = _get_campaign(db, campaign_id)
    now = datetime.utcnow()
    row.deleted_at = now
    row.scheduled_at = None
    row.updated_at = now
    db.commit()
    return {"status": "deleted", "id": row.id}


def _breakdown(db: Session, send_id: int) -> dict:
    by_platform = {}
    for platform, state, n in (
        db.query(AdminPushTicket.platform, AdminPushTicket.status, func.count(AdminPushTicket.id))
        .filter(AdminPushTicket.push_send_id == send_id)
        .group_by(AdminPushTicket.platform, AdminPushTicket.status)
    ):
        by_platform.setdefault(str(platform or "unknown"), {})[state] = int(n)
    reasons = [
        {"error": e or "Unknown", "count": int(n)}
        for e, n in (
            db.query(AdminPushTicket.error, func.count(AdminPushTicket.id))
            .filter(AdminPushTicket.push_send_id == send_id, AdminPushTicket.status == "failed")
            .group_by(AdminPushTicket.error)
            .order_by(func.count(AdminPushTicket.id).desc())
        )
    ]
    return {"by_platform": by_platform, "failure_reasons": reasons}


@router.get("/{campaign_id}")
def get_campaign(
    campaign_id: int,
    db: Session = Depends(get_db),
    current_admin=Depends(get_current_admin),  # noqa: ARG001
):
    row = _get_campaign(db, campaign_id)
    sends = (
        db.query(AdminPushSend)
        .filter(AdminPushSend.campaign_id == campaign_id)
        .order_by(AdminPushSend.queued_at.desc())
        .limit(50)
        .all()
    )
    latest = next((s for s in sends if s.mode != "test"), None)
    return {
        "campaign": _campaign_item(row, latest, sum(1 for s in sends if s.mode != "test")),
        "sends": [{**_send_item(s), **_breakdown(db, s.id)} for s in sends],
    }


def _refuse_if_sending(db: Session, campaign_id: int) -> None:
    busy = (
        db.query(AdminPushSend.id)
        .filter(AdminPushSend.campaign_id == campaign_id, AdminPushSend.status.in_(["queued", "sending"]))
        .first()
    )
    if busy:
        raise HTTPException(status_code=409, detail="This campaign is already sending.")


def _start(db: Session, campaign_id: int, mode: str, background_tasks: BackgroundTasks) -> dict:
    row = _get_campaign(db, campaign_id)
    if row.status == "archived":
        raise HTTPException(status_code=409, detail="Unarchive this campaign before sending it.")
    _refuse_if_sending(db, campaign_id)
    row.scheduled_at = None  # sending now replaces any schedule
    db.commit()
    send_row = create_send(db, campaign_id, mode)
    background_tasks.add_task(run_send, send_row.id)
    return {"status": "queued", "send": _send_item(send_row)}


@router.post("/{campaign_id}/send")
def send_now(
    campaign_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_admin=Depends(get_current_admin),  # noqa: ARG001
):
    return _start(db, campaign_id, "send_now", background_tasks)


@router.post("/{campaign_id}/resend")
def resend(
    campaign_id: int,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_admin=Depends(get_current_admin),  # noqa: ARG001
):
    return _start(db, campaign_id, "resend", background_tasks)


@router.post("/{campaign_id}/test")
def send_test(
    campaign_id: int,
    payload: TestSendPayload,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_admin=Depends(get_current_admin),  # noqa: ARG001
):
    """Send to one account's phones only, to check how it looks."""
    _get_campaign(db, campaign_id)
    email = payload.email.strip().lower()
    user = db.query(User).filter(func.lower(User.email) == email, User.deleted_at.is_(None)).first()
    if not user:
        raise HTTPException(status_code=404, detail="No account with that email.")
    phones = token_query(db, "all").filter(PushToken.user_id == user.id).count()
    if not phones:
        raise HTTPException(status_code=404, detail="That account has no phone with notifications on.")
    send_row = create_send(db, campaign_id, "test", test_email=email)
    background_tasks.add_task(run_send, send_row.id, user.id)
    return {"status": "queued", "phones": phones, "send": _send_item(send_row)}


@router.get("/{campaign_id}/failures")
def list_failures(
    campaign_id: int,
    send_id: int | None = Query(None),
    db: Session = Depends(get_db),
    current_admin=Depends(get_current_admin),  # noqa: ARG001
):
    query = db.query(AdminPushSend).filter(AdminPushSend.campaign_id == campaign_id)
    send = query.filter(AdminPushSend.id == send_id).first() if send_id else query.order_by(AdminPushSend.queued_at.desc()).first()
    if not send:
        raise HTTPException(status_code=404, detail="No sends found.")
    rows = (
        db.query(AdminPushTicket, User.email, User.full_name)
        .outerjoin(User, User.id == AdminPushTicket.user_id)
        .filter(AdminPushTicket.push_send_id == send.id, AdminPushTicket.status == "failed")
        .order_by(AdminPushTicket.id.asc())
        .limit(500)
        .all()
    )
    return {
        "send_id": send.id,
        "items": [
            {
                "id": t.id,
                "user_id": t.user_id,
                "email": email,
                "name": name,
                "platform": t.platform,
                "error": t.error,
                "message": t.error_message,
                "at": _utc_iso(t.checked_at or t.created_at),
            }
            for t, email, name in rows
        ],
    }


def _run_send_job(send_id: int) -> None:
    """Kept for one-off scripts (e.g. /home/ubuntu/glucoforager/newyear.py)."""
    run_send(send_id)
