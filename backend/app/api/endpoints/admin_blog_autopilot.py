"""Admin: the blog autopilot's weekly topic plan - review, swap, re-plan, draft now."""

from __future__ import annotations

import logging
import threading
from datetime import datetime, timezone
from math import ceil

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..admin_dependencies import get_current_admin, require_staff_permission
from ...core.config import settings
from ...database import SessionLocal, get_db
from ...models.admin_user import AdminUser
from ...models.blog_post import BlogPost
from ...models.blog_topic import BlogTopic
from ...services import blog_autopilot
from ...services.blog_keyword_research import topic_key
from ...services.google_keyword_volume import configured as google_volume_configured
from ...services.google_keyword_volume import keyword_volume
from ...services.blog_search_console import MAX_UPLOAD, load_export, read_export, refresh_opportunities, save_export

router = APIRouter(prefix="/admin/blog/autopilot", tags=["admin-blog"])
logger = logging.getLogger(__name__)

_RUNNING: dict[str, bool] = {"plan": False}


def _topic(t: BlogTopic, posts: dict[int, BlogPost], published: dict[str, dict]) -> dict:
    post = posts.get(t.post_id) if t.post_id else None
    return {
        "id": t.id,
        "week_of": t.week_of.isoformat(),
        "keyword": t.keyword,
        "title_idea": t.title_idea,
        "angle": t.angle,
        "reason": t.reason,
        "score": t.score,
        "signals": t.signals or {},
        "opportunity": blog_autopilot.topic_opportunity(t, published.get(topic_key(t.keyword))),
        "questions": t.questions or [],
        "related": (t.related or [])[:10],
        "status": t.status,
        "planned_for": t.planned_for.isoformat() if t.planned_for else None,
        "error": t.error,
        "post": {"id": post.id, "title": post.title, "status": post.status, "slug": post.slug} if post else None,
    }


@router.get("")
def autopilot_overview(
    page: int = Query(1, ge=1),
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
    staff: AdminUser = Depends(require_staff_permission("blog.read")),  # noqa: ARG001
):
    blog_autopilot.release_stuck_drafts(db)
    page_size = 12
    query = db.query(BlogTopic)
    total = query.count()
    page_count = max(1, ceil(total / page_size))
    page = min(page, page_count)
    topics = (
        query.order_by(BlogTopic.week_of.desc(), BlogTopic.planned_for.asc().nulls_last(), BlogTopic.score.desc(), BlogTopic.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    post_ids = [t.post_id for t in topics if t.post_id]
    posts = {p.id: p for p in db.query(BlogPost).filter(BlogPost.id.in_(post_ids)).all()} if post_ids else {}
    keys = {topic_key(t.keyword) for t in topics} - {""}
    published = {}
    if keys:
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        live_posts = (
            db.query(BlogPost.id, BlogPost.title, BlogPost.focus_keyword)
            .filter(BlogPost.status == "published", (BlogPost.published_at.is_(None) | (BlogPost.published_at <= now)))
            .order_by(BlogPost.published_at.desc().nulls_last(), BlogPost.id.desc())
        )
        for post_id, title, keyword in live_posts:
            for key in {topic_key(title or ""), topic_key(keyword or "")} & keys:
                published.setdefault(key, {"id": post_id, "title": title})
    snapshot = load_export(db)
    return {
        "enabled": blog_autopilot.schedule_enabled(db),
        "daily_drafts": blog_autopilot.daily_drafts_enabled(db),
        "bing_configured": bool((settings.bing_webmaster_api_key or "").strip()),
        "google_volume_configured": google_volume_configured(),
        "ai_configured": bool((settings.openai_api_key or "").strip()),
        "planning": _RUNNING["plan"],
        "drafting": query.filter(BlogTopic.status == "drafting").first() is not None,
        "page": page,
        "page_count": page_count,
        "total": total,
        "search_console": {
            "imported_at": snapshot.get("imported_at"),
            "query_count": len(snapshot.get("queries", [])),
            "refreshes": refresh_opportunities(snapshot),
        },
        "topics": [_topic(t, posts, published) for t in topics],
    }


@router.post("/search-console")
def import_search_console(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
    staff: AdminUser = Depends(require_staff_permission("blog.write")),  # noqa: ARG001
):
    try:
        snapshot = read_export(file.file.read(MAX_UPLOAD + 1), settings.site_url or "https://www.glucoforager.com")
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    save_export(db, snapshot)
    return {"note": f"Imported {len(snapshot['queries']):,} queries and {len(snapshot['pages']):,} pages."}


class PlanRequest(BaseModel):
    force: bool = False


class DraftScheduleRequest(BaseModel):
    enabled: bool


@router.post("/schedule")
def update_schedule(
    payload: DraftScheduleRequest,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
    staff: AdminUser = Depends(require_staff_permission("blog.write")),  # noqa: ARG001
):
    blog_autopilot.set_schedule_enabled(db, payload.enabled)
    note = "Automatic planning and drafting enabled." if payload.enabled else "Automatic planning and drafting paused. Manual actions are available."
    return {"note": note}


class GoogleVolumeRequest(BaseModel):
    topic_ids: list[int] = Field(min_length=1, max_length=12)


@router.post("/google-volume")
def refresh_google_volume(
    payload: GoogleVolumeRequest,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
    staff: AdminUser = Depends(require_staff_permission("blog.write")),  # noqa: ARG001
):
    if not google_volume_configured():
        raise HTTPException(status_code=409, detail="Google Keyword Planner isn’t configured.")
    rows = db.query(BlogTopic.id, BlogTopic.keyword).filter(BlogTopic.id.in_(payload.topic_ids)).all()
    if not rows:
        raise HTTPException(status_code=404, detail="No matching topics found.")
    db.rollback()
    with httpx.Client(timeout=12) as client:
        estimates = keyword_volume(client, list(dict.fromkeys(row.keyword for row in rows)))
    updated = 0
    topics = (
        db.query(BlogTopic)
        .filter(BlogTopic.id.in_([row.id for row in rows]), BlogTopic.status != "drafting")
        .order_by(BlogTopic.id)
        .with_for_update()
        .all()
    )
    for topic in topics:
        if markets := estimates.get(topic.keyword.casefold().strip()):
            signals = topic.signals or {}
            topic.signals = {
                **signals,
                "google_monthly_searches": {**(signals.get("google_monthly_searches") or {}), **markets},
            }
            updated += 1
    db.commit()
    if not updated:
        return {"note": "No Google estimates were saved for this page. Existing estimates were kept."}
    return {"note": f"Saved Google estimates for {updated} of {len(rows)} topics on this page."}


@router.post("/draft-schedule")
def update_draft_schedule(
    payload: DraftScheduleRequest,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
    staff: AdminUser = Depends(require_staff_permission("blog.write")),  # noqa: ARG001
):
    blog_autopilot.set_daily_drafts(db, payload.enabled)
    return {"note": "Draft frequency saved. Re-plan unwritten topics to apply it to the current plan."}


def _plan_in_background(force: bool) -> None:
    db = SessionLocal()
    try:
        blog_autopilot.plan_week(db, force=force)
    except Exception:
        logger.exception("Manual blog plan failed")
    finally:
        _RUNNING["plan"] = False
        db.close()


@router.post("/plan", status_code=202)
def run_plan(
    payload: PlanRequest,
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
    staff: AdminUser = Depends(require_staff_permission("blog.write")),  # noqa: ARG001
):
    if _RUNNING["plan"]:
        raise HTTPException(status_code=409, detail="Research is already running")
    _RUNNING["plan"] = True
    threading.Thread(target=_plan_in_background, args=(payload.force,), daemon=True).start()
    return {"started": True, "note": "Research takes about 10 minutes."}


@router.post("/topics/{topic_id}/swap")
def swap(
    topic_id: int,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
    staff: AdminUser = Depends(require_staff_permission("blog.write")),  # noqa: ARG001
):
    topic = db.get(BlogTopic, topic_id)
    if not topic or topic.status not in {"planned", "reserve", "failed"}:
        raise HTTPException(status_code=404, detail="Topic can't be swapped")
    replacement = blog_autopilot.swap_topic(db, topic)
    return {"skipped": topic_id, "replacement": replacement.id if replacement else None}


def _draft_in_background(topic_id: int) -> None:
    db = SessionLocal()
    try:
        topic = blog_autopilot.claim_topic(db, topic_id=topic_id)
        if topic:
            blog_autopilot.draft_topic(db, topic)
    finally:
        db.close()


@router.post("/topics/{topic_id}/draft", status_code=202)
def draft_now(
    topic_id: int,
    db: Session = Depends(get_db),
    current_admin: AdminUser = Depends(get_current_admin),  # noqa: ARG001
    staff: AdminUser = Depends(require_staff_permission("blog.write")),  # noqa: ARG001
):
    topic = db.get(BlogTopic, topic_id)
    if not topic or topic.status not in {"planned", "reserve", "failed"}:
        raise HTTPException(status_code=409, detail="Topic is already drafted or in progress")
    threading.Thread(target=_draft_in_background, args=(topic_id,), daemon=True).start()
    return {"started": True, "note": "The draft takes 1-2 minutes; you'll get an email when it's ready."}
