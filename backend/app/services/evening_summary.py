"""Evening push at 8:30 pm in each user's own time zone.

- Something logged today: a short summary ("Today: 112 g carbs, 18 g under your goal").
- Nothing logged but a streak going: a reminder that the streak ends tonight.
- Otherwise nothing.

Sent at most once per local day, only to users with push on, a known time zone and the
summary not switched off. The whole job is off unless EVENING_SUMMARY_ENABLED is set; it
replaces the old daily-challenge streak nudge, which went out at one UTC time for everyone."""

from __future__ import annotations

import logging
from datetime import date, datetime, time, timedelta

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy.orm import Session

from ..core.config import settings
from ..database import SessionLocal
from ..models.glucose_reading import GlucoseReading
from ..models.meal_log_entry import MealLogEntry
from ..models.push_token import PushToken
from ..models.user import User
from . import glucose_targets
from .expo_push_service import send_expo_push_messages

logger = logging.getLogger(__name__)
_SCHEDULER: BackgroundScheduler | None = None
SEND_AT = time(20, 30)
# Checked every 15 minutes; anyone whose local time is within this window gets theirs.
WINDOW = timedelta(minutes=45)


def local_now(user: User, now_utc: datetime) -> datetime:
    return now_utc + timedelta(minutes=user.utc_offset_minutes or 0)


def build_message(db: Session, user: User, now_utc: datetime) -> dict | None:
    """Title, body and screen to open for this user's evening push, or None."""
    from ..api.endpoints.app_health_log import _carb_goal_for_user, logging_streak_days

    local = local_now(user, now_utc)
    # Local midnight, as the naive UTC time the database stores.
    today_start = datetime.combine(local.date(), time()) - timedelta(minutes=user.utc_offset_minutes or 0)
    meals = db.query(MealLogEntry).filter(MealLogEntry.user_id == user.id, MealLogEntry.logged_at >= today_start).all()
    readings = (
        db.query(GlucoseReading)
        .filter(GlucoseReading.user_id == user.id, GlucoseReading.logged_at >= today_start)
        .all()
    )
    streak = logging_streak_days(db, user.id, today_start)

    if not meals and not readings:
        if streak >= 2:
            return {
                "title": f"Your {streak}-day streak ends tonight",
                "body": "Log one meal or glucose reading to keep it going.",
                "screen": "LogMeal",
            }
        return None

    carbs = round(sum(m.carbs_g for m in meals if m.carbs_g is not None))
    goal, mode = _carb_goal_for_user(user)
    if carbs and goal and mode == "ceiling":
        diff = goal - carbs
        title = f"Today: {carbs} g carbs, {abs(diff)} g {'under' if diff >= 0 else 'over'} your goal"
    elif carbs:
        title = f"Today: {carbs} g carbs"
    else:
        title = "Today's log"

    parts = []
    if meals:
        parts.append(f"{len(meals)} meal{'s' if len(meals) != 1 else ''} logged")
    if readings:
        targets = glucose_targets.targets_for(user)
        on_target = sum(
            1 for r in readings if glucose_targets.classify(r.value_mg_dl, r.context, targets)["status"] == "in_range"
        )
        n = len(readings)
        parts.append(f"{on_target} of {n} glucose reading{'s' if n != 1 else ''} on target")
    if streak >= 2:
        parts.append(f"{streak}-day streak")
    return {"title": title, "body": " · ".join(parts) + ".", "screen": "FoodLog"}


def due(user: User, now_utc: datetime) -> bool:
    local = local_now(user, now_utc)
    start = datetime.combine(local.date(), SEND_AT)
    return start <= local < start + WINDOW and user.evening_summary_sent_on != local.date()


def run_evening_summary_job(now_utc: datetime | None = None, only_user_id: int | None = None) -> dict:
    now_utc = now_utc or datetime.utcnow()
    db = SessionLocal()
    sent = considered = 0
    try:
        has_push = db.query(PushToken.id).filter(PushToken.user_id == User.id, PushToken.enabled.is_(True)).exists()
        query = db.query(User).filter(
            User.deleted_at.is_(None),
            User.suspended_at.is_(None),
            User.utc_offset_minutes.is_not(None),
            User.evening_summary_enabled.is_(True),
            has_push,
        )
        if only_user_id is not None:
            query = query.filter(User.id == only_user_id)
        for user in query.all():
            if only_user_id is None and not due(user, now_utc):
                continue
            considered += 1
            message = build_message(db, user, now_utc)
            # Marked even when there's nothing to say, so the user is only looked at once a day.
            user.evening_summary_sent_on = local_now(user, now_utc).date()
            db.commit()
            if not message:
                continue
            tokens = db.query(PushToken).filter(PushToken.user_id == user.id, PushToken.enabled.is_(True)).all()
            result = send_expo_push_messages(
                [
                    {
                        "to": t.token,
                        "sound": "default",
                        "title": message["title"],
                        "body": message["body"],
                        "data": {"kind": "evening_summary", "deeplink": message["screen"]},
                    }
                    for t in tokens
                ]
            )
            sent += result.success_count
        if considered:
            logger.info("Evening summary: users=%s pushes=%s", considered, sent)
        return {"users": considered, "sent": sent}
    except Exception:
        db.rollback()
        logger.exception("Evening summary job failed")
        return {"users": considered, "sent": sent}
    finally:
        db.close()


def start_evening_summary_scheduler() -> None:
    global _SCHEDULER
    if _SCHEDULER or not settings.evening_summary_enabled:
        return
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(
        run_evening_summary_job,
        CronTrigger(minute="0,15,30,45"),
        id="evening_summary",
        replace_existing=True,
        max_instances=1,
        coalesce=True,
    )
    scheduler.start()
    _SCHEDULER = scheduler
    logger.info("Evening summary scheduler started")
