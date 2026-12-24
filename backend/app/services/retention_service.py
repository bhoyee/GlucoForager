"""Retention by signup week, for the admin Retention page.

A user "came back in week N" if they used the app on any day 7(N-1)+1 .. 7N days after the
day they signed up (signup day itself doesn't count). "Regular" = came back in at least 3 of
their first 4 weeks: the number the 40% goal is measured on. A week is only counted for
users whose week has fully passed, so young cohorts never look worse than they are.
"""

from __future__ import annotations

from collections import defaultdict
from datetime import date, datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models.ai_request import AIRequest
from ..models.glucose_reading import GlucoseReading
from ..models.meal_log_entry import MealLogEntry
from ..models.recipe_history import RecipeHistory
from ..models.user import User
from ..models.user_active_day import UserActiveDay

GOAL_REGULAR_PCT = 40
REGULAR_MIN_WEEKS = 3  # of the first 4


def _pct(part: int, whole: int) -> float | None:
    return round(100.0 * part / whole, 1) if whole else None


def _week_start(d: date) -> date:
    return d - timedelta(days=d.weekday())


def build_retention_report(db: Session, *, weeks: int = 12, today: date | None = None) -> dict:
    today = today or datetime.utcnow().date()
    weeks = max(4, min(int(weeks or 12), 52))
    first_week = _week_start(today) - timedelta(weeks=weeks - 1)

    users = (
        db.query(User.id, User.created_at)
        .filter(User.created_at >= datetime.combine(first_week, datetime.min.time()))
        .all()
    )
    signup_day = {u.id: u.created_at.date() for u in users if u.created_at}
    ids = list(signup_day)

    active: dict[int, set[date]] = defaultdict(set)
    if ids:
        for row in db.query(UserActiveDay.user_id, UserActiveDay.day).filter(UserActiveDay.user_id.in_(ids)):
            active[row.user_id].add(row.day)

    # Did something useful on signup day: logged a meal/reading, used AI, or got recipes.
    first_day_action: set[int] = set()
    if ids:
        for model in (MealLogEntry, GlucoseReading, AIRequest, RecipeHistory):
            rows = db.query(model.user_id, func.min(model.created_at)).filter(model.user_id.in_(ids)).group_by(model.user_id)
            for user_id, first_at in rows:
                if first_at and first_at.date() == signup_day.get(user_id):
                    first_day_action.add(user_id)

    def came_back(user_id: int, week: int) -> bool | None:
        start = signup_day[user_id] + timedelta(days=7 * (week - 1) + 1)
        end = signup_day[user_id] + timedelta(days=7 * week)
        if end >= today:
            return None  # week not over yet
        return any(start <= d <= end for d in active[user_id])

    cohorts = []
    totals = {"signups": 0, "regular": 0, "regular_eligible": 0}
    for i in range(weeks):
        wk = first_week + timedelta(weeks=i)
        members = [uid for uid, d in signup_day.items() if wk <= d < wk + timedelta(days=7)]
        row = {"week_start": wk.isoformat(), "signups": len(members)}
        row["first_day_action"] = sum(1 for uid in members if uid in first_day_action)
        row["first_day_action_pct"] = _pct(row["first_day_action"], len(members))
        for week in (1, 2, 3, 4):
            results = [came_back(uid, week) for uid in members]
            known = [r for r in results if r is not None]
            row[f"week{week}"] = sum(known)
            row[f"week{week}_eligible"] = len(known)
            row[f"week{week}_pct"] = _pct(sum(known), len(known))
        regular_known = 0
        regular = 0
        for uid in members:
            per_week = [came_back(uid, w) for w in (1, 2, 3, 4)]
            if None in per_week:
                continue
            regular_known += 1
            if sum(per_week) >= REGULAR_MIN_WEEKS:
                regular += 1
        row["regular"] = regular
        row["regular_eligible"] = regular_known
        row["regular_pct"] = _pct(regular, regular_known)
        totals["signups"] += len(members)
        totals["regular"] += regular
        totals["regular_eligible"] += regular_known
        cohorts.append(row)

    # Weekly active users (anyone who used the app that week), last `weeks` weeks.
    active_weeks = []
    rows = (
        db.query(UserActiveDay.user_id, UserActiveDay.day)
        .filter(UserActiveDay.day >= first_week)
        .all()
    )
    by_week: dict[date, set[int]] = defaultdict(set)
    for user_id, day in rows:
        by_week[_week_start(day)].add(user_id)
    for i in range(weeks):
        wk = first_week + timedelta(weeks=i)
        active_weeks.append({"week_start": wk.isoformat(), "active_users": len(by_week.get(wk, ())), "partial": wk == _week_start(today)})

    finished = [c for c in cohorts if c["week1_eligible"]]
    w1_known = sum(c["week1_eligible"] for c in finished)
    return {
        "goal_regular_pct": GOAL_REGULAR_PCT,
        "summary": {
            "signups": totals["signups"],
            "regular_pct": _pct(totals["regular"], totals["regular_eligible"]),
            "regular_users": totals["regular"],
            "regular_eligible": totals["regular_eligible"],
            "week1_pct": _pct(sum(c["week1"] for c in finished), w1_known),
            "first_day_action_pct": _pct(sum(c["first_day_action"] for c in cohorts), totals["signups"]),
            "active_last_7_days": db.query(func.count(func.distinct(UserActiveDay.user_id)))
            .filter(UserActiveDay.day > today - timedelta(days=7))
            .scalar()
            or 0,
            "signups_last_7_days": sum(1 for d in signup_day.values() if d > today - timedelta(days=7)),
        },
        "cohorts": cohorts,
        "weekly_active": active_weeks,
    }
