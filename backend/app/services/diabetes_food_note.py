"""Shared rule-based "is this food diabetes-friendly" heuristic, used by both the
barcode lookup (app_health_log.py) and the AI photo scan (app_food_scan.py) so the
two paths give consistent verdicts from the same named, transparent signals -
not a medical verdict, just visible flags a viewer can judge for themselves."""

# Sugar per serving/100g at or above this is flagged "high sugar" - a commonly used
# nutrition-label rule of thumb, not a personalized threshold.
HIGH_SUGAR_THRESHOLD_G = 10
# Ultra-processed on the NOVA classification (1=unprocessed, 4=ultra-processed).
ULTRA_PROCESSED_NOVA_GROUP = 4
# Meaningful carb load with very little fiber to slow absorption.
LOW_FIBER_CARB_THRESHOLD_G = 15
LOW_FIBER_THRESHOLD_G = 2


def build_diabetes_note(
    *,
    carbs_g: float | None,
    sugars_g: float | None,
    fiber_g: float | None,
    nova_group: float | int | None = None,
    nutriscore_grade: str | None = None,
) -> dict:
    # Carbs is the single most diabetes-relevant number here. Without it, "no red
    # flags triggered" is not the same as "confirmed fine" - defaulting to good_fit
    # in that case would be false confidence, not caution, so surface that plainly
    # as its own state instead of guessing.
    if carbs_g is None:
        return {
            "verdict": "unknown",
            "flags": [],
            "nova_group": nova_group,
            "nutriscore_grade": nutriscore_grade,
        }

    flags: list[str] = []

    if sugars_g is not None and sugars_g >= HIGH_SUGAR_THRESHOLD_G:
        flags.append("High in sugar")

    if isinstance(nova_group, (int, float)) and int(nova_group) == ULTRA_PROCESSED_NOVA_GROUP:
        flags.append("Highly processed")

    if carbs_g is not None and carbs_g >= LOW_FIBER_CARB_THRESHOLD_G and (fiber_g is None or fiber_g < LOW_FIBER_THRESHOLD_G):
        flags.append("Low fiber for its carbs")

    if len(flags) == 0:
        verdict = "good_fit"
    elif len(flags) == 1:
        verdict = "moderate"
    else:
        verdict = "use_caution"

    return {
        "verdict": verdict,
        "flags": flags,
        "nova_group": nova_group,
        "nutriscore_grade": nutriscore_grade,
    }


_VERDICT_RANK = {"good_fit": 0, "moderate": 1, "use_caution": 2}


def reconcile_with_impact(note: dict | None, impact: dict | None, *, pct_of_meal: float | None = None,
                          per_serving: bool = True) -> dict | None:
    """Raise the verdict so it never contradicts the glucose-impact estimate or the meal's carb
    load shown on the same screen. A plate of pasta can pass every sugar/fibre/processing check
    and still be a sharp rise: before this it showed "Good choice" above a "Sharp rise" chart.

    per_serving=False means the numbers are per 100g (no serving size known): 100g is often not
    a real portion (dry oats, crackers), so a sharp rise there only lifts the verdict to
    "moderate" (mind the portion), never to "use caution"."""
    if not note or note.get("verdict") not in _VERDICT_RANK:
        return note
    level = (impact or {}).get("impact")
    floor = "good_fit"
    flags = list(note.get("flags") or [])
    if level == "sharp":
        flags.append("Likely a sharp rise" if per_serving else "Sharp rise per 100g - mind the portion")
        floor = "use_caution" if per_serving else "moderate"
    elif level == "moderate":
        flags.append("Moderate rise expected")
        floor = "moderate"
    if pct_of_meal is not None and pct_of_meal > 100:
        flags.append("More carbs than a typical meal for your goal")
        floor = "use_caution"
    verdict = note["verdict"]
    if _VERDICT_RANK[floor] > _VERDICT_RANK[verdict]:
        verdict = floor
    return {**note, "verdict": verdict, "flags": list(dict.fromkeys(flags))}
