from __future__ import annotations

import logging

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from datetime import timedelta

from .blog_autopilot import release_stuck_drafts, run_draft_day_job, run_weekly_plan_job

logger = logging.getLogger(__name__)
_SCHEDULER: BackgroundScheduler | None = None


def start_blog_autopilot_scheduler() -> None:
    """Plan on Sunday evening and write each scheduled draft at 6am UK time."""
    global _SCHEDULER
    if _SCHEDULER:
        return

    # One API process: anything still "drafting" at startup was cut off by the restart.
    from ..database import SessionLocal

    db = SessionLocal()
    try:
        release_stuck_drafts(db, older_than=timedelta(0))
    except Exception:  # noqa: BLE001
        logger.exception("Blog autopilot: could not release interrupted drafts")
    finally:
        db.close()

    scheduler = BackgroundScheduler(timezone="Europe/London")
    scheduler.add_job(
        run_weekly_plan_job,
        CronTrigger(day_of_week="sun", hour=20, minute=0, timezone=scheduler.timezone),
        id="blog_autopilot_plan",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
        misfire_grace_time=3 * 3600,
    )
    scheduler.add_job(
        run_draft_day_job,
        CronTrigger(hour=6, minute=0, timezone=scheduler.timezone),
        id="blog_autopilot_draft",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
        misfire_grace_time=6 * 3600,
    )
    scheduler.start()
    _SCHEDULER = scheduler
    logger.info("Blog autopilot scheduler started")
