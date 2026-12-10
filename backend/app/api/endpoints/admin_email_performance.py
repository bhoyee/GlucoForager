from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session

from ..admin_dependencies import get_current_admin
from ...core.config import settings
from ...database import get_db
from ...models.admin_email_campaign import AdminEmailCampaign
from ...models.admin_user import AdminUser
from ...models.email_delivery import EmailDelivery, EmailDeliveryClick
from ...models.user import User
from ...services.campaign_queue import sent_today

router = APIRouter(prefix="/admin/email-performance", tags=["admin-email-performance"])

# Filter on the page -> campaign kinds.
SOURCES = {
    "blog": ("blog_newsletter", "blog_all_users"),
    "newsletter": ("newsletter",),
    "user_email": ("user_email",),
}
_STAT_COLUMNS = {
    "recipients": EmailDelivery.id,
    "sent": EmailDelivery.sent_at,
    "delivered": EmailDelivery.delivered_at,
    "opened": EmailDelivery.opened_at,
    "clicked": EmailDelivery.clicked_at,
    "failed": EmailDelivery.failed_at,
    "complained": EmailDelivery.complained_at,
    "unsubscribed": EmailDelivery.unsubscribed_at,
}


def _utc_iso(value: datetime | None) -> str | None:
    return f"{value.isoformat()}Z" if value else None


def _rate_base(stats: dict) -> int:
    """People the email reached: rates are out of delivered, falling back to sent when
    Resend's delivered events haven't arrived."""
    return stats["delivered"] or stats["sent"]


def _with_rates(stats: dict) -> dict:
    base = _rate_base(stats)
    return {
        **stats,
        "waiting": stats["recipients"] - stats["sent"],
        "open_rate": min(100, round(100 * stats["opened"] / base)) if base else 0,
        "click_rate": min(100, round(100 * stats["clicked"] / base)) if base else 0,
    }


def _stats(row) -> dict:
    return _with_rates({name: int(getattr(row, name) or 0) for name in _STAT_COLUMNS})


def _stat_columns() -> list:
    return [func.count(column).label(name) for name, column in _STAT_COLUMNS.items()]


def post_email_stats(db: Session, post_id: int) -> list[dict]:
    """Totals per send for one blog post (no names), for the post's edit page."""
    rows = (
        db.query(AdminEmailCampaign, *_stat_columns())
        .join(EmailDelivery, EmailDelivery.campaign_id == AdminEmailCampaign.id)
        .filter(AdminEmailCampaign.blog_post_id == post_id, AdminEmailCampaign.deleted_at.is_(None))
        .group_by(AdminEmailCampaign.id)
        .order_by(AdminEmailCampaign.id.asc())
        .all()
    )
    return [
        {"id": row[0].id, "kind": row[0].kind, "sent_at": _utc_iso(row[0].created_at), **_stats(row)} for row in rows
    ]


@router.get("", response_model=dict)
def list_email_performance(
    source: str | None = None,
    days: int = 90,
    q: str | None = None,
    page: int = 1,
    page_size: int = 20,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
):
    page = max(1, page)
    page_size = min(max(1, page_size), 100)

    # Only sends with recipient records: earlier emails were never tracked, and tests are left out.
    query = (
        db.query(AdminEmailCampaign, *_stat_columns())
        .join(EmailDelivery, EmailDelivery.campaign_id == AdminEmailCampaign.id)
        .filter(AdminEmailCampaign.deleted_at.is_(None))
    )
    if source:
        if source not in SOURCES:
            raise HTTPException(status_code=400, detail="Invalid source")
        query = query.filter(AdminEmailCampaign.kind.in_(SOURCES[source]))
    if days > 0:
        query = query.filter(AdminEmailCampaign.created_at >= datetime.utcnow() - timedelta(days=days))
    if q and q.strip():
        query = query.filter(AdminEmailCampaign.subject.icontains(q.strip(), autoescape=True))

    totals = query.with_entities(*_stat_columns()).one()
    grouped = query.group_by(AdminEmailCampaign.id)
    total = grouped.count()
    rows = (
        grouped.order_by(AdminEmailCampaign.created_at.desc(), AdminEmailCampaign.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": [
            {
                "id": row[0].id,
                "kind": row[0].kind,
                "mode": row[0].mode,
                "subject": row[0].subject,
                "blog_post_id": row[0].blog_post_id,
                "sent_at": _utc_iso(row[0].created_at),
                **_stats(row),
            }
            for row in rows
        ],
        "totals": _stats(totals),
        "daily_limit": settings.campaign_emails_per_day,
        "sent_today": sent_today(db),
        "page": page,
        "page_size": page_size,
        "total": total,
    }


def _recipient_filters() -> dict:
    sent = EmailDelivery.sent_at.isnot(None)
    return {
        "opened": EmailDelivery.opened_at.isnot(None),
        "clicked": EmailDelivery.clicked_at.isnot(None),
        "not_opened": sent & EmailDelivery.opened_at.is_(None) & EmailDelivery.failed_at.is_(None),
        "failed": EmailDelivery.failed_at.isnot(None),
        "waiting": EmailDelivery.sent_at.is_(None),
        "unsubscribed": EmailDelivery.unsubscribed_at.isnot(None) | EmailDelivery.complained_at.isnot(None),
    }


@router.get("/{campaign_id}/recipients", response_model=dict)
def list_recipients(
    campaign_id: int,
    show: str = "all",
    q: str | None = None,
    page: int = 1,
    page_size: int = 25,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
):
    """Who received one email, and what each person did with it."""
    page = max(1, page)
    page_size = min(max(1, page_size), 100)
    campaign = (
        db.query(AdminEmailCampaign.id)
        .filter(AdminEmailCampaign.id == campaign_id, AdminEmailCampaign.deleted_at.is_(None))
        .first()
    )
    if not campaign:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Email not found")

    base = (
        db.query(EmailDelivery, User.full_name)
        .outerjoin(User, User.id == EmailDelivery.user_id)
        .filter(EmailDelivery.campaign_id == campaign_id)
    )
    filters = _recipient_filters()
    counts = {"all": base.count(), **{name: base.filter(clause).count() for name, clause in filters.items()}}

    query = base
    if show != "all":
        if show not in filters:
            raise HTTPException(status_code=400, detail="Invalid filter")
        query = query.filter(filters[show])
    if q and q.strip():
        term = q.strip()
        query = query.filter(
            or_(EmailDelivery.email.icontains(term, autoescape=True), User.full_name.icontains(term, autoescape=True))
        )
    total = query.count()
    # Most engaged first.
    rows = (
        query.order_by(
            EmailDelivery.clicked_at.desc().nulls_last(),
            EmailDelivery.opened_at.desc().nulls_last(),
            EmailDelivery.id.asc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )

    links: dict[int, list[dict]] = {}
    delivery_ids = [delivery.id for delivery, _ in rows]
    if delivery_ids:
        for click in (
            db.query(EmailDeliveryClick)
            .filter(EmailDeliveryClick.delivery_id.in_(delivery_ids))
            .order_by(EmailDeliveryClick.first_clicked_at.asc())
        ):
            links.setdefault(click.delivery_id, []).append({"url": click.url, "clicks": click.click_count})

    top_links = (
        db.query(
            EmailDeliveryClick.url,
            func.count(EmailDeliveryClick.delivery_id).label("people"),
            func.sum(EmailDeliveryClick.click_count).label("clicks"),
        )
        .join(EmailDelivery, EmailDelivery.id == EmailDeliveryClick.delivery_id)
        .filter(EmailDelivery.campaign_id == campaign_id)
        .group_by(EmailDeliveryClick.url)
        .order_by(func.count(EmailDeliveryClick.delivery_id).desc())
        .limit(10)
        .all()
    )

    return {
        "items": [
            {
                "id": delivery.id,
                "user_id": delivery.user_id,
                "name": (full_name or "").strip() or None,
                "email": delivery.email,
                "sent_at": _utc_iso(delivery.sent_at),
                "delivered_at": _utc_iso(delivery.delivered_at),
                "failed_at": _utc_iso(delivery.failed_at),
                "failure_reason": delivery.failure_reason,
                "complained_at": _utc_iso(delivery.complained_at),
                "opened_at": _utc_iso(delivery.opened_at),
                "open_count": delivery.open_count,
                "clicked_at": _utc_iso(delivery.clicked_at),
                "click_count": delivery.click_count,
                "unsubscribed_at": _utc_iso(delivery.unsubscribed_at),
                "links": links.get(delivery.id, []),
            }
            for delivery, full_name in rows
        ],
        "counts": counts,
        "top_links": [{"url": r.url, "people": int(r.people), "clicks": int(r.clicks or 0)} for r in top_links],
        "page": page,
        "page_size": page_size,
        "total": total,
    }
