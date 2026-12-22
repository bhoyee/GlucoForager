"""Turns the AI's per-dish menu reading into a personal answer: best picks, okay with a
tweak, best to skip. Verdicts use the same rules as the photo scan (build_diabetes_note +
reconcile_with_impact), on the middle of the dish's carb range, so a high-carb dish can never
be a "best pick". Personal to today's carbs left when the user has a carb ceiling."""
from __future__ import annotations

from .diabetes_food_note import build_diabetes_note, reconcile_with_impact
from .glucose_impact import estimate_impact

GROUP_FOR_VERDICT = {"good_fit": "best", "moderate": "tweak", "use_caution": "skip"}
GROUP_LIMITS = {"best": 6, "tweak": 8, "skip": 8}
MAX_DISHES = 40
CATEGORIES = {"starter", "main", "side", "dessert", "drink", "other"}


def _num(v) -> float | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    try:
        return float(str(v).strip())
    except (TypeError, ValueError):
        return None


def _text(v, limit: int) -> str | None:
    if not isinstance(v, str):
        return None
    v = " ".join(v.split()).strip()
    return v[:limit] if v else None


def build_dish(raw: dict, *, meal_budget_g: int | None, carbs_left_g: float | None) -> dict | None:
    name = _text(raw.get("name"), 80)
    lo, hi = _num(raw.get("carbs_min_g")), _num(raw.get("carbs_max_g"))
    if not name or lo is None or hi is None or lo < 0 or hi < 0:
        return None
    if lo > hi:
        lo, hi = hi, lo
    lo, hi = min(lo, 400.0), min(hi, 400.0)
    mid = (lo + hi) / 2
    sugars, fiber = _num(raw.get("sugars_g")), _num(raw.get("fiber_g"))
    impact = estimate_impact(
        carbs_g=mid, fiber_g=fiber, protein_g=_num(raw.get("protein_g")), fat_g=_num(raw.get("fat_g")),
        sugars_g=sugars, is_drink=raw.get("category") == "drink",
    )
    pct = round(100 * mid / meal_budget_g) if meal_budget_g else None
    note = reconcile_with_impact(build_diabetes_note(carbs_g=mid, sugars_g=sugars, fiber_g=fiber), impact,
                                 pct_of_meal=pct)
    verdict = note["verdict"]
    flags = list(note.get("flags") or [])
    # Even a gentle dish is not a "best pick" tonight if it alone is more than the carbs left.
    if carbs_left_g is not None and lo > carbs_left_g and verdict == "good_fit":
        verdict = "moderate"
        flags.append("More than your carbs left today")
    if verdict not in GROUP_FOR_VERDICT:
        return None
    category = raw.get("category") if raw.get("category") in CATEGORIES else "other"
    english = _text(raw.get("english_name"), 80)
    return {
        "name": name,
        "english_name": english if english and english.lower() != name.lower() else None,
        "description": _text(raw.get("description"), 80),
        "category": category,
        "carbs_min_g": round(lo),
        "carbs_max_g": round(hi),
        "carbs_g": round(mid),
        "verdict": verdict,
        "impact": (impact or {}).get("impact"),
        "flags": flags,
        "tip": _text(raw.get("tip"), 120),
    }


def build_menu_result(parsed: dict, *, carb_goal_g: int | None, goal_mode: str, carbs_logged_today_g: float,
                      pages: int) -> dict:
    if not parsed.get("is_menu"):
        return {"is_menu": False, "pages": pages}
    ceiling = goal_mode == "ceiling" and bool(carb_goal_g)
    meal_budget = round(carb_goal_g / 3) if ceiling else None
    carbs_left = max(0.0, carb_goal_g - carbs_logged_today_g) if ceiling else None
    groups = {"best": [], "tweak": [], "skip": []}
    seen = set()
    raw_dishes = parsed.get("dishes") if isinstance(parsed.get("dishes"), list) else []
    for raw in raw_dishes[:MAX_DISHES]:
        if not isinstance(raw, dict):
            continue
        dish = build_dish(raw, meal_budget_g=meal_budget, carbs_left_g=carbs_left)
        if not dish or dish["name"].lower() in seen:
            continue
        seen.add(dish["name"].lower())
        groups[GROUP_FOR_VERDICT[dish["verdict"]]].append(dish)
    # Mains first among the best picks (that's the real decision), then fewest carbs.
    order = {"main": 0, "starter": 1, "side": 2, "drink": 3, "dessert": 4, "other": 5}
    groups["best"].sort(key=lambda d: (order[d["category"]], d["carbs_g"]))
    groups["tweak"].sort(key=lambda d: (order[d["category"]], d["carbs_g"]))
    groups["skip"].sort(key=lambda d: -d["carbs_g"])
    total = sum(len(v) for v in groups.values())
    unreadable = sorted({int(p) for p in (parsed.get("unreadable_pages") or [])
                         if isinstance(p, (int, float)) and 1 <= int(p) <= pages})
    return {
        "is_menu": True,
        "restaurant": _text(parsed.get("restaurant"), 60),
        "language": _text(parsed.get("language"), 30),
        "pages": pages,
        "unreadable_pages": unreadable,
        "dish_count": total,
        "carb_goal_g": carb_goal_g if ceiling else None,
        "carbs_left_g": round(carbs_left) if carbs_left is not None else None,
        "goal_mode": goal_mode,
        "groups": {k: v[:GROUP_LIMITS[k]] for k, v in groups.items()},
        "more": {k: max(0, len(v) - GROUP_LIMITS[k]) for k, v in groups.items()},
    }
