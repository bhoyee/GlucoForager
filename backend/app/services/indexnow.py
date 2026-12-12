"""Tells Bing (and the other IndexNow search engines: Yandex, Seznam, Naver) about new,
changed and removed blog posts and recipe pages, so they are crawled within hours.

A check runs every 15 minutes and compares the public pages with what was last
reported, so posts published by Autopilot, scheduled posts going live, edits and
unpublished pages are all covered, and nothing is sent twice. Google does not use
IndexNow; it finds new pages through the sitemap.

Turned on by setting INDEXNOW_KEY. The key must match the file at
https://www.glucoforager.com/<key>.txt."""

from __future__ import annotations

import logging
from datetime import datetime

import httpx
from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.interval import IntervalTrigger
from sqlalchemy import text
from sqlalchemy.orm import Session

from ..core.config import settings
from ..database import SessionLocal, engine
from ..models.blog_post import BlogPost
from ..models.indexnow_url import IndexNowUrl

logger = logging.getLogger(__name__)
_SCHEDULER: BackgroundScheduler | None = None
ENDPOINT = "https://api.indexnow.org/indexnow"
MAX_URLS_PER_REQUEST = 10_000
_LOCK_ID = 7_210_002


def _site() -> str:
    return settings.site_url.rstrip("/")


def public_pages(db: Session) -> dict[str, datetime]:
    """Every public blog post and recipe page, with when it last changed."""
    from ..api.endpoints.public_recipes import _all_public, recipe_slug

    site = _site()
    now = datetime.utcnow()
    pages: dict[str, datetime] = {}
    posts = db.query(BlogPost).filter(
        BlogPost.status == "published", BlogPost.published_at.is_not(None), BlogPost.published_at <= now
    )
    for post in posts:
        pages[f"{site}/blog/{post.slug}"] = max(post.published_at, post.updated_at or post.published_at)
    for recipe in _all_public(db):
        pages[f"{site}/recipes/{recipe_slug(recipe)}"] = recipe.updated_at or recipe.created_at or now
    return pages


def pages_to_report(db: Session) -> tuple[dict[str, datetime | None], list[str]]:
    """Pages that are new, changed or removed since they were last reported, and the
    listing pages to report with them."""
    current = public_pages(db)
    reported = {row.url: row.last_modified for row in db.query(IndexNowUrl)}
    changes: dict[str, datetime | None] = {}
    for url, modified in current.items():
        before = reported.get(url)
        if before is None or modified > before:
            changes[url] = modified
    for url, before in reported.items():
        if before is not None and url not in current:
            changes[url] = None  # removed: search engines see it is gone and drop it
    site = _site()
    listings = sorted(
        {f"{site}/blog" for url in changes if url.startswith(f"{site}/blog/")}
        | {f"{site}/recipes" for url in changes if url.startswith(f"{site}/recipes/")}
    )
    return changes, listings


def submit(urls: list[str]) -> bool:
    """Send pages to IndexNow. True if every batch was accepted."""
    host = settings.site_url.split("://", 1)[-1].split("/", 1)[0]
    key = settings.indexnow_key
    for start in range(0, len(urls), MAX_URLS_PER_REQUEST):
        response = httpx.post(
            ENDPOINT,
            json={
                "host": host,
                "key": key,
                "keyLocation": f"{_site()}/{key}.txt",
                "urlList": urls[start : start + MAX_URLS_PER_REQUEST],
            },
            timeout=30,
        )
        if response.status_code not in (200, 202):
            logger.warning("IndexNow refused %s pages: %s %s", len(urls), response.status_code, response.text[:200])
            return False
    return True


def report_changes() -> int:
    """Report new, changed and removed pages. Returns how many were reported."""
    if not settings.indexnow_key:
        return 0
    with engine.connect() as lock:
        locked = lock.execute(text("SELECT pg_try_advisory_lock(:id)"), {"id": _LOCK_ID}).scalar()
        lock.commit()
        if not locked:
            return 0
        db = SessionLocal()
        try:
            changes, listings = pages_to_report(db)
            if not changes:
                return 0
            if not submit(sorted(changes) + listings):
                return 0  # tried again at the next check
            now = datetime.utcnow()
            for url, modified in changes.items():
                db.merge(IndexNowUrl(url=url, last_modified=modified, submitted_at=now))
            db.commit()
            logger.info("IndexNow: reported %s pages", len(changes))
            return len(changes)
        except Exception:
            db.rollback()
            logger.exception("IndexNow check failed")
            return 0
        finally:
            db.close()
            lock.rollback()
            lock.execute(text("SELECT pg_advisory_unlock(:id)"), {"id": _LOCK_ID})
            lock.commit()


def start_indexnow_scheduler() -> None:
    global _SCHEDULER
    if _SCHEDULER or not settings.indexnow_key:
        return
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(
        report_changes,
        IntervalTrigger(minutes=15),
        id="indexnow",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
        next_run_time=datetime.utcnow(),
    )
    scheduler.start()
    _SCHEDULER = scheduler
    logger.info("IndexNow scheduler started")
