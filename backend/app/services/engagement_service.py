"""Engagement messages, each switched on/off from the admin Engagement page (both off by default,
so deploying never messages anyone by itself):

- Come-back nudge: new users who went quiet. Day 3-5 after signup with no app use for 2 days,
  and day 7-9 with no use for 3 days. Push if they allowed notifications, otherwise email
  (respecting the marketing unsubscribe). At most one of each, ever.
- Weekly recap push: Sunday 6 pm local, to people who logged something that week; opens the
  Weekly recap screen.

Runs every 15 minutes and sends to people whose local time is in the window (UTC when the
time zone is unknown), like the evening summary.
"""

from __future__ import annotations

import html
import logging
from datetime import date, datetime, time, timedelta

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger
from sqlalchemy.orm import Session

from ..database import SessionLocal
from ..models.glucose_reading import GlucoseReading
from ..models.meal_log_entry import MealLogEntry
from ..models.push_token import PushToken
from ..models.user import User
from ..models.user_active_day import UserActiveDay
from ..models.user_activity_event import UserActivityEvent
from . import glucose_targets
from .expo_push_service import send_expo_push_messages
from .settings_service import _get_value, _set_value
from .user_activity_service import add_user_activity

logger = logging.getLogger(__name__)
_SCHEDULER: BackgroundScheduler | None = None

COMEBACK_KEY = "engagement_comeback_enabled"
WEEKLY_RECAP_KEY = "engagement_weekly_recap_enabled"
COMEBACK_AT = time(12, 0)  # lunchtime: a natural moment to log a meal
WEEKLY_RECAP_AT = time(18, 0)  # Sunday evening
WINDOW = timedelta(minutes=45)
# stage: (first day after signup, last day, days without using the app)
COMEBACK_STAGES = {"d3": (3, 5, 2), "d7": (7, 9, 3)}
COMEBACK_EVENT = "nudge.comeback"
WEEKLY_RECAP_EVENT = "push.weekly_recap"


# ── settings ────────────────────────────────────────────────────────────────

def get_engagement_settings(db: Session) -> dict:
    return {
        "comeback_enabled": _get_value(db, COMEBACK_KEY) == "1",
        "weekly_recap_enabled": _get_value(db, WEEKLY_RECAP_KEY) == "1",
    }


def update_engagement_settings(db: Session, *, comeback_enabled: bool | None = None, weekly_recap_enabled: bool | None = None) -> dict:
    if comeback_enabled is not None:
        _set_value(db, COMEBACK_KEY, "1" if comeback_enabled else "0")
    if weekly_recap_enabled is not None:
        _set_value(db, WEEKLY_RECAP_KEY, "1" if weekly_recap_enabled else "0")
    return get_engagement_settings(db)


# ── messages (also used for the admin previews) ─────────────────────────────

def _first_name(user_name: str | None) -> str:
    return (user_name or "").strip().split(" ")[0] or "there"


def comeback_push(stage: str, last_meal: dict | None = None) -> dict:
    if stage == "d3":
        if last_meal and last_meal.get("name"):
            carbs = last_meal.get("carbs")
            carbs_text = f" (about {round(carbs)} g carbs)" if carbs is not None else ""
            return {
                "title": "What are you eating today?",
                "body": f"Last time: {last_meal['name']}{carbs_text}. Type today's meal and see the carbs in seconds.",
            }
        return {"title": "Quick carb check?", "body": "Type what you're eating today and see the carbs in seconds."}
    return {
        "title": "One meal a day is enough",
        "body": "Snap or type one meal today. We'll estimate the carbs and show a lower-carb swap if it's high.",
    }


def comeback_email(stage: str, name: str | None) -> dict:
    first = html.escape(_first_name(name))
    if stage == "d3":
        return {
            "subject": "Not sure what's in your next meal?",
            "heading": "Your carb answer is a tap away",
            "body_html": (
                f"<p>Hi {first},</p>"
                "<p style=\"line-height:1.6;\">Just type what you're about to eat, like <em>jollof rice and chicken</em> "
                "or <em>two slices of pepperoni pizza</em>, and GlucoForager estimates the carbs in a few seconds. "
                "You can also snap a photo of your plate or scan a restaurant menu.</p>"
                "<p style=\"line-height:1.6;\">Try it with your next meal.</p>"
            ),
        }
    return {
        "subject": "One meal a day is enough",
        "heading": "A small habit that adds up",
        "body_html": (
            f"<p>Hi {first},</p>"
            "<p style=\"line-height:1.6;\">You don't need to log everything. People who log just one meal a day soon start "
            "to spot which meals work best for them.</p>"
            "<p style=\"line-height:1.6;\">Open GlucoForager, type or snap today's meal, and you'll see the carbs, plus a "
            "lower-carb swap if it's on the high side.</p>"
        ),
    }


def weekly_recap_push(meals: int, avg_carbs: int | None, readings: int, on_target: int) -> dict:
    title = f"Your week: {meals} meal{'s' if meals != 1 else ''} logged" if meals else "Your week in GlucoForager"
    parts = []
    if avg_carbs is not None:
        parts.append(f"about {avg_carbs} g carbs per meal")
    if readings:
        parts.append(f"{on_target} of {readings} glucose reading{'s' if readings != 1 else ''} on target")
    body = (" · ".join(parts).capitalize() + ". " if parts else "") + "Tap to see your weekly recap."
    return {"title": title, "body": body}


# ── helpers ─────────────────────────────────────────────────────────────────

def _local_now(user: User, now_utc: datetime) -> datetime:
    return now_utc + timedelta(minutes=user.utc_offset_minutes or 0)


def _in_window(local: datetime, at: time) -> bool:
    start = datetime.combine(local.date(), at)
    return start <= local < start + WINDOW


def _push_tokens(db: Session, user_id: int) -> list[PushToken]:
    return db.query(PushToken).filter(PushToken.user_id == user_id, PushToken.enabled.is_(True)).all()


def _sent_stages(db: Session, user_id: int) -> set[str]:
    rows = db.query(UserActivityEvent.metadata_json).filter(
        UserActivityEvent.user_id == user_id, UserActivityEvent.event_type == COMEBACK_EVENT
    )
    return {(m or {}).get("stage") for (m,) in rows}


def _push(tokens: list[PushToken], message: dict, kind: str, deeplink: str) -> int:
    result = send_expo_push_messages(
        [
            {"to": t.token, "sound": "default", "title": message["title"], "body": message["body"],
             "data": {"kind": kind, "deeplink": deeplink}}
            for t in tokens
        ]
    )
    return result.success_count


def _last_meal(db: Session, user_id: int) -> dict | None:
    meal = (
        db.query(MealLogEntry).filter(MealLogEntry.user_id == user_id).order_by(MealLogEntry.logged_at.desc()).first()
    )
    if not meal:
        return None
    return {"name": (meal.food_name or meal.description or "")[:40], "carbs": meal.carbs_g}


def comeback_stage_due(db: Session, user: User, today: date) -> str | None:
    if not user.created_at:
        return None
    days = (today - user.created_at.date()).days
    for stage, (first, last, quiet) in COMEBACK_STAGES.items():
        if first <= days <= last:
            recent = (
                db.query(UserActiveDay.day)
                .filter(UserActiveDay.user_id == user.id, UserActiveDay.day > today - timedelta(days=quiet + 1),
                        UserActiveDay.day < today)
                .first()
            )
            used_today = db.query(UserActiveDay.day).filter(UserActiveDay.user_id == user.id, UserActiveDay.day == today).first()
            if recent or used_today:
                return None
            if stage in _sent_stages(db, user.id):
                return None
            return stage
    return None


# ── jobs ────────────────────────────────────────────────────────────────────

def run_comeback_job(now_utc: datetime | None = None) -> dict:
    from .email_service import send_comeback_email

    now_utc = now_utc or datetime.utcnow()
    db = SessionLocal()
    sent = {"push": 0, "email": 0}
    try:
        if not get_engagement_settings(db)["comeback_enabled"]:
            return sent
        oldest = now_utc - timedelta(days=11)
        users = (
            db.query(User)
            .filter(User.created_at >= oldest, User.deleted_at.is_(None), User.suspended_at.is_(None))
            .all()
        )
        for user in users:
            local = _local_now(user, now_utc)
            if not _in_window(local, COMEBACK_AT):
                continue
            stage = comeback_stage_due(db, user, now_utc.date())
            if not stage:
                continue
            tokens = _push_tokens(db, user.id)
            channel = None
            if tokens:
                if _push(tokens, comeback_push(stage, _last_meal(db, user.id)), "comeback", "LogMeal"):
                    channel = "push"
            elif user.email and not user.dunning_opt_out:
                content = comeback_email(stage, user.full_name)
                try:
                    send_comeback_email(user.email, user.id, **content)
                    channel = "email"
                except Exception:
                    logger.exception("Come-back email failed user_id=%s", user.id)
            if channel:
                sent[channel] += 1
                add_user_activity(db, user_id=user.id, event_type=COMEBACK_EVENT,
                                  label=f"Come-back {channel} ({stage})", source="engagement",
                                  metadata={"stage": stage, "channel": channel}, commit=True)
        if sent["push"] or sent["email"]:
            logger.info("Come-back nudges sent: %s", sent)
        return sent
    except Exception:
        db.rollback()
        logger.exception("Come-back job failed")
        return sent
    finally:
        db.close()


def weekly_recap_message(db: Session, user: User, now_utc: datetime) -> dict | None:
    since = now_utc - timedelta(days=7)
    meals = db.query(MealLogEntry).filter(MealLogEntry.user_id == user.id, MealLogEntry.logged_at >= since).all()
    readings = db.query(GlucoseReading).filter(GlucoseReading.user_id == user.id, GlucoseReading.logged_at >= since).all()
    if not meals and not readings:
        return None
    carbs = [m.carbs_g for m in meals if m.carbs_g is not None]
    avg = round(sum(carbs) / len(carbs)) if carbs else None
    on_target = 0
    if readings:
        targets = glucose_targets.targets_for(user)
        on_target = sum(
            1 for r in readings if glucose_targets.classify(r.value_mg_dl, r.context, targets)["status"] == "in_range"
        )
    return weekly_recap_push(len(meals), avg, len(readings), on_target)


def run_weekly_recap_job(now_utc: datetime | None = None) -> dict:
    now_utc = now_utc or datetime.utcnow()
    db = SessionLocal()
    sent = 0
    try:
        if not get_engagement_settings(db)["weekly_recap_enabled"]:
            return {"sent": 0}
        has_push = db.query(PushToken.id).filter(PushToken.user_id == User.id, PushToken.enabled.is_(True)).exists()
        users = db.query(User).filter(User.deleted_at.is_(None), User.suspended_at.is_(None), has_push).all()
        for user in users:
            local = _local_now(user, now_utc)
            if local.weekday() != 6 or not _in_window(local, WEEKLY_RECAP_AT):
                continue
            already = (
                db.query(UserActivityEvent.id)
                .filter(UserActivityEvent.user_id == user.id, UserActivityEvent.event_type == WEEKLY_RECAP_EVENT,
                        UserActivityEvent.created_at >= now_utc - timedelta(days=5))
                .first()
            )
            if already:
                continue
            message = weekly_recap_message(db, user, now_utc)
            # Marked even when there's nothing to say, so the user is only looked at once a week.
            add_user_activity(db, user_id=user.id, event_type=WEEKLY_RECAP_EVENT,
                              label="Weekly recap push" if message else "Weekly recap skipped (nothing logged)",
                              source="engagement", metadata={"sent": bool(message)}, commit=True)
            if message and _push(_push_tokens(db, user.id), message, "weekly_recap", "WeeklyRecap"):
                sent += 1
        if sent:
            logger.info("Weekly recap pushes sent: %s", sent)
        return {"sent": sent}
    except Exception:
        db.rollback()
        logger.exception("Weekly recap job failed")
        return {"sent": sent}
    finally:
        db.close()


def run_engagement_jobs() -> None:
    run_comeback_job()
    run_weekly_recap_job()


def engagement_stats(db: Session, days: int = 30) -> dict:
    since = datetime.utcnow() - timedelta(days=days)
    rows = (
        db.query(UserActivityEvent.event_type, UserActivityEvent.metadata_json)
        .filter(UserActivityEvent.event_type.in_([COMEBACK_EVENT, WEEKLY_RECAP_EVENT]),
                UserActivityEvent.created_at >= since)
        .all()
    )
    stats = {"comeback_push": 0, "comeback_email": 0, "weekly_recap": 0}
    for event_type, meta in rows:
        meta = meta or {}
        if event_type == COMEBACK_EVENT:
            stats["comeback_email" if meta.get("channel") == "email" else "comeback_push"] += 1
        elif meta.get("sent"):
            stats["weekly_recap"] += 1
    return stats


def start_engagement_scheduler() -> None:
    global _SCHEDULER
    if _SCHEDULER:
        return
    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(run_engagement_jobs, CronTrigger(minute="5,20,35,50"), id="engagement",
                      replace_existing=True, max_instances=1, coalesce=True)
    scheduler.start()
    _SCHEDULER = scheduler
    logger.info("Engagement scheduler started")
