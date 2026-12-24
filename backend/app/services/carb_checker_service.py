"""Free website carb checker (glucoforager.com/carb-checker): anyone types a meal and sees the
carbs, no signup, with a "Get the free app" button under the answer.

It reuses the app's typed-meal estimate (same answers, same cache), with limits so it can't
be abused or run up a bill:
- an on/off switch and a cap on NEW AI checks per day for the whole site (admin, default 50);
  meals someone already checked come from the cache, cost nothing and don't count;
- per visitor (IP address, stored only as a hash): 3 checks a day, one every 10 seconds;
- 150 characters, food text only (no links); a hidden form field catches simple bots.
"""

from __future__ import annotations

import hashlib
import re
from datetime import date, datetime, timedelta

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.orm import Session

from ..models.carb_checker_day import CarbCheckerDay
from . import meal_carb_estimate as mce
from .settings_service import _get_value, _set_value

ENABLED_KEY = "carb_checker_enabled"
DAILY_CAP_KEY = "carb_checker_daily_cap"
DEFAULT_DAILY_CAP = 50
MAX_DAILY_CAP = 1000
PER_VISITOR_PER_DAY = 3
SECONDS_BETWEEN_CHECKS = 10
MAX_CHARS = 150
# Measured on the typed-meal estimate (see meal_carb_estimate): about 0.2 US cents a new check.
COST_PER_AI_CALL_USD = 0.002

# Shown under the checker (for people and for search engines); only answers already in the
# cache are shown, so the page itself never triggers an AI call.
EXAMPLE_MEALS = [
    "Slice of pepperoni pizza",
    "Chicken burrito with rice and beans",
    "Big Mac and medium fries",
    "Bowl of spaghetti bolognese",
    "Two slices of white toast with butter",
    "Bowl of porridge with banana",
    "Chicken tikka masala with rice",
    "Jollof rice and chicken",
    "Cheeseburger with no bun",
    "Greek yogurt with berries",
    "Fish and chips",
    "Bagel with cream cheese",
]


class CheckRefused(Exception):
    def __init__(self, code: str, message: str, status: int = 429):
        super().__init__(message)
        self.code, self.message, self.status = code, message, status


# ── settings ────────────────────────────────────────────────────────────────

def get_settings(db: Session) -> dict:
    try:
        cap = int(_get_value(db, DAILY_CAP_KEY) or DEFAULT_DAILY_CAP)
    except ValueError:
        cap = DEFAULT_DAILY_CAP
    return {"enabled": _get_value(db, ENABLED_KEY) != "0", "daily_cap": max(0, min(MAX_DAILY_CAP, cap))}


def update_settings(db: Session, *, enabled: bool | None = None, daily_cap: int | None = None) -> dict:
    if enabled is not None:
        _set_value(db, ENABLED_KEY, "1" if enabled else "0")
    if daily_cap is not None:
        _set_value(db, DAILY_CAP_KEY, str(max(0, min(MAX_DAILY_CAP, int(daily_cap)))))
    return get_settings(db)


# ── counting ────────────────────────────────────────────────────────────────

def _bump(db: Session, field: str, n: int = 1, day: date | None = None) -> int:
    column = getattr(CarbCheckerDay, field)
    stmt = (
        pg_insert(CarbCheckerDay)
        .values(day=day or datetime.utcnow().date(), **{field: n})
        .on_conflict_do_update(index_elements=[CarbCheckerDay.day], set_={field: column + n})
        .returning(column)
    )
    value = db.execute(stmt).scalar()
    db.commit()
    return int(value or 0)


def record_app_click(db: Session) -> None:
    _bump(db, "app_clicks")


def stats(db: Session, days: int = 30) -> dict:
    since = datetime.utcnow().date() - timedelta(days=days - 1)
    rows = db.query(CarbCheckerDay).filter(CarbCheckerDay.day >= since).order_by(CarbCheckerDay.day.desc()).all()
    daily = [
        {"day": r.day.isoformat(), "checks": r.checks, "ai_calls": r.ai_calls, "limited": r.limited,
         "app_clicks": r.app_clicks}
        for r in rows
    ]
    totals = {k: sum(d[k] for d in daily) for k in ("checks", "ai_calls", "limited", "app_clicks")}
    today = next((d for d in daily if d["day"] == datetime.utcnow().date().isoformat()), None)
    return {
        "days": days,
        "daily": daily,
        "totals": totals,
        "today": today or {"checks": 0, "ai_calls": 0, "limited": 0, "app_clicks": 0},
        "cost_usd": round(totals["ai_calls"] * COST_PER_AI_CALL_USD, 2),
        "cost_per_check_usd": COST_PER_AI_CALL_USD,
    }


# ── the check ───────────────────────────────────────────────────────────────

def clean_meal(text: str | None) -> str:
    meal = re.sub(r"\s+", " ", (text or "")).strip()
    if len(meal) < 2 or len(meal) > MAX_CHARS or not re.search(r"[^\W\d_]", meal):
        raise CheckRefused("invalid", f"Describe a meal in up to {MAX_CHARS} characters.", 422)
    if re.search(r"https?:|www\.|<|>|@|\{|\}", meal, re.IGNORECASE):
        raise CheckRefused("invalid", "Please describe a meal, e.g. chicken burrito with rice.", 422)
    return meal


def _visitor(ip: str | None) -> str:
    return hashlib.sha256(f"carb-checker:{ip or 'unknown'}".encode("utf-8")).hexdigest()[:24]


def check_meal(db: Session, *, ip: str | None, meal: str | None, trap: str | None = None) -> dict:
    """Returns {"result": estimate, "remaining_today": n}; raises CheckRefused otherwise."""
    if trap:
        # Hidden field only a bot fills in. Answer like a normal refusal.
        raise CheckRefused("invalid", "Please describe a meal, e.g. chicken burrito with rice.", 422)
    settings = get_settings(db)
    if not settings["enabled"]:
        raise CheckRefused("disabled", "The carb checker is resting today. Get the free app to check any meal.", 503)
    text = clean_meal(meal)

    visitor = _visitor(ip)
    today = datetime.utcnow().date().isoformat()
    if mce.cache.incr(f"carb_checker:gap:{visitor}", ttl_seconds=SECONDS_BETWEEN_CHECKS) > 1:
        raise CheckRefused("too_fast", "One moment, then try again.")
    used = mce.cache.incr(f"carb_checker:day:{visitor}:{today}", ttl_seconds=26 * 3600)
    if used > PER_VISITOR_PER_DAY:
        _bump(db, "limited")
        raise CheckRefused(
            "daily_limit",
            f"That's your {PER_VISITOR_PER_DAY} free checks for today. Get the free app for unlimited carb checks.",
        )

    result = mce.cached_estimate(text)
    if result is None:
        if _bump(db, "ai_calls") > settings["daily_cap"]:
            _bump(db, "ai_calls", -1)
            _bump(db, "limited")
            raise CheckRefused("busy", "The carb checker is busy today. Get the free app to check any meal now.")
        result, _ = mce.estimate_meal_carbs(text)
        if result is None:
            raise CheckRefused("unavailable", "We couldn't check that right now. Please try again in a minute.", 503)

    _bump(db, "checks")
    if not result.get("recognized"):
        raise CheckRefused("not_food", "That doesn't look like a meal. Try something like: chicken burrito with rice.", 422)
    return {"meal": text, "result": result, "remaining_today": max(0, PER_VISITOR_PER_DAY - used)}


def examples() -> list[dict]:
    out = []
    for meal in EXAMPLE_MEALS:
        result = mce.cached_estimate(meal)
        if result and result.get("recognized"):
            out.append({"meal": meal, "carbs_g": result["carbs_g"], "carbs_range": result.get("carbs_range")})
    return out


def warm_examples() -> int:
    """Run once after deploy (and the cache keeps answers 30 days): fills in example answers."""
    made = 0
    for meal in EXAMPLE_MEALS:
        if mce.cached_estimate(meal) is None:
            result, _ = mce.estimate_meal_carbs(meal)
            made += int(result is not None)
    return made


_SCHEDULER = None


def start_carb_checker_scheduler() -> None:
    """Keeps the example answers filled (cached answers expire after 30 days). At most 12 small
    AI calls a month; does nothing when they're all cached."""
    global _SCHEDULER
    if _SCHEDULER:
        return
    from apscheduler.schedulers.background import BackgroundScheduler
    from apscheduler.triggers.cron import CronTrigger

    scheduler = BackgroundScheduler(timezone="UTC")
    scheduler.add_job(warm_examples, CronTrigger(hour=3, minute=40, timezone="UTC"), id="carb_checker_examples",
                      replace_existing=True, max_instances=1, coalesce=True, misfire_grace_time=3600)
    scheduler.start()
    _SCHEDULER = scheduler
