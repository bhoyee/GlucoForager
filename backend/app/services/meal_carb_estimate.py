"""Carb estimate for a typed meal ("jollof rice and chicken" -> ~55g, "Jollof rice").

Typed meals are how most people log homemade food; without a carb number they'd add
nothing to the carb ring or the carb insights. One short AI call, cached
by meal text (the same text gives the same answer for everyone), so repeats are free.
Always an estimate - the app labels it as one and lets the user adjust it.
"""

from __future__ import annotations

import hashlib
import json
import logging
import re

from openai import OpenAI

from ..core.config import settings
from .cache_service import CacheService
from .llm_params import MAIN_MODEL

logger = logging.getLogger(__name__)
cache = CacheService()

# Chosen on a 15-meal test (Dec 2026): gpt-4o-mini counted deep-fried chicken as 0g; gpt-6.2-sol
# scored 14-15/15 in a realistic range, ~3 s, ~0.2 US cent an estimate. Same main model as the rest
# of the app. Cached by text and only called once typing pauses. No food-specific rules in the prompt on purpose: the model
# uses its own nutrition knowledge and says what it assumed.
MODEL = MAIN_MODEL
MAX_DESCRIPTION_CHARS = 300
CACHE_TTL_SECONDS = 30 * 24 * 3600
MAX_CARBS_G = 400

SYSTEM_PROMPT = """You are a nutrition expert estimating carbohydrates for a meal that someone with diabetes typed into a food log.

Estimate the way a careful dietitian would, using standard nutrition data and how each food is most commonly made, bought or served. Use the amounts the person gave; where they gave none, assume a typical adult serving. Where the text leaves something open that changes the carbs (how it was cooked, sweetened or not, portion), use the most likely version and say what you assumed.

Return ONLY JSON:
{"recognized": true|false,
 "food_name": "the main dish only, max 3 words, sentence case, no amounts or sides (e.g. 'Jollof rice' for 'jollof rice and chicken')",
 "items": [{"name": "short name with the amount or preparation if it matters, max 6 words (e.g. 'Fried chicken breast, breaded')", "carbs_g": integer}],
 "carbs_g": integer (the sum of the items),
 "carbs_low": integer, "carbs_high": integer (a realistic range for the whole meal, given what is unclear),
 "assumed": "one short sentence on the assumption that matters most for the carbs, or null",
 "confidence": "high"|"medium"|"low"}
- items: every food and drink mentioned, at most 8.
- If the text is not food or drink, return {"recognized": false}."""


def normalize(description: str) -> str:
    return re.sub(r"\s+", " ", (description or "").strip().lower())


def _clean(data: dict) -> dict | None:
    if not isinstance(data, dict) or not data.get("recognized"):
        return {"recognized": False}
    try:
        carbs = int(round(float(data.get("carbs_g"))))
    except (TypeError, ValueError):
        return None
    name = re.sub(r"\s+", " ", str(data.get("food_name") or "")).strip()[:60]
    items = []
    for item in (data.get("items") or [])[:8]:
        try:
            items.append({"name": str(item["name"])[:50], "carbs_g": max(0, int(round(float(item["carbs_g"]))))})
        except (KeyError, TypeError, ValueError):
            continue
    if items:
        # The total must match the breakdown the app shows.
        carbs = sum(i["carbs_g"] for i in items)
    confidence = data.get("confidence") if data.get("confidence") in ("high", "medium", "low") else "medium"
    total = max(0, min(MAX_CARBS_G, carbs))
    try:
        low, high = int(round(float(data.get("carbs_low")))), int(round(float(data.get("carbs_high"))))
        carbs_range = [max(0, low), min(MAX_CARBS_G, high)] if low <= total <= high and high > low else None
    except (TypeError, ValueError):
        carbs_range = None
    assumed = re.sub(r"\s+", " ", str(data.get("assumed") or "")).strip()[:160] or None
    return {
        "recognized": True,
        "food_name": name or None,
        "carbs_g": total,
        "carbs_range": carbs_range,
        "items": items,
        "assumed": assumed,
        "confidence": confidence,
    }


def _cache_key(text: str) -> str:
    return "meal_estimate:v6:" + hashlib.sha1(text.encode("utf-8")).hexdigest()


def cached_estimate(description: str) -> dict | None:
    """The saved answer for this meal text, if anyone has asked before (costs nothing)."""
    text = normalize(description)
    cached = cache.get(_cache_key(text)) if text else None
    if cached:
        try:
            return json.loads(cached)
        except ValueError:
            return None
    return None


def estimate_meal_carbs(description: str) -> tuple[dict | None, bool]:
    """Returns (estimate or None on failure, from_cache)."""
    text = normalize(description)
    if not text:
        return None, False
    key = _cache_key(text)
    cached = cached_estimate(text)
    if cached:
        return cached, True
    if not settings.openai_api_key:
        return None, False
    try:
        client = OpenAI(api_key=settings.openai_api_key)
        resp = client.chat.completions.create(
            model=MODEL,
            messages=[{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": text[:MAX_DESCRIPTION_CHARS]}],
            reasoning_effort="low",
            max_completion_tokens=3000,
            response_format={"type": "json_object"},
            timeout=20,
        )
        result = _clean(json.loads(resp.choices[0].message.content or "{}"))
    except Exception:  # noqa: BLE001 - an estimate is optional; the meal still saves without it
        logger.warning("Meal carb estimate failed", exc_info=True)
        return None, False
    if result is not None:
        cache.set(key, json.dumps(result), ttl_seconds=CACHE_TTL_SECONDS)
    return result, False
