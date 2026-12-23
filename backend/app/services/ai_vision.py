import json
import logging
import re
from typing import Any, Dict

from openai import OpenAI, OpenAIError

from ..core.config import settings
from .llm_params import completion_params

logger = logging.getLogger(__name__)

FOOD_SCAN_SYSTEM_PROMPT = (
    "You are analyzing a single photo for a diabetes nutrition-tracking app. Determine: "
    "1) Is this actually a food or drink item (not a barcode, receipt, unrelated object, or person)? "
    "2) If yes, what is it, as specifically as you can reasonably tell? "
    "3) Estimate its nutrition for the typical serving shown: carbohydrates (g), sugars (g), fiber (g), protein (g), "
    "fat (g), calories, plus the portion you assumed and the carbs of each main component (at most 5). "
    "Respond with ONLY a JSON object, no other text, in exactly this shape: "
    '{"is_food": true or false, "name": "short food name" or null, '
    '"confidence": "high" | "medium" | "low", '
    '"is_packaged": true if it is a packaged or branded product (bottle, jar, tub, packet, can, '
    'wrapped bar) rather than a prepared meal or loose food, else false, '
    '"portion": "e.g. 1 plate (about 350g)" or null, '
    '"carbs_g": number or null, "sugars_g": number or null, "fiber_g": number or null, '
    '"protein_g": number or null, "fat_g": number or null, "calories": number or null, '
    '"items": [{"name": "string", "carbs_g": number}], '
    '"tip": "one short, practical way to make this meal gentler on blood sugar" or null}. '
    "If is_food is false, set every other field to null. "
    "If it is food but you cannot make a reasonable nutrition estimate, still set is_food true and name it, "
    'but set confidence to "low" and the numeric fields to null. '
    "Never invent precise-looking numbers you are not reasonably confident in - a null or omission is better than "
    "false precision, since this feeds a health-related estimate."
)


MENU_SCAN_SYSTEM_PROMPT = (
    "You read restaurant menus for a diabetes app. You get 1 to 4 photos, which are pages of ONE menu. "
    "Read every dish and drink you can see, in any language. For each, estimate nutrition for the usual "
    "restaurant portion as served (not a home portion). Carbs are the most important number: give a realistic "
    "range (min and max grams) because restaurant portions vary. "
    "Respond with ONLY a JSON object in exactly this shape: "
    '{"is_menu": true or false, "restaurant": "name if printed" or null, "language": "e.g. English, Spanish", '
    '"unreadable_pages": [page numbers (1-based) you could not read clearly], '
    '"dishes": [{"name": "dish name exactly as printed", '
    '"english_name": "English name if the printed name is not English, else null", '
    '"description": "what it is in plain English, at most 8 words", '
    '"category": "starter" | "main" | "side" | "dessert" | "drink" | "other", '
    '"carbs_min_g": number, "carbs_max_g": number, "sugars_g": number or null, "fiber_g": number or null, '
    '"protein_g": number or null, "fat_g": number or null, '
    '"tip": "one short way to order it gentler on blood sugar, at most 12 words" or null}]}. '
    "Each tip must be specific to that dish and about blood sugar only (carbs, portion, what to pair or swap), "
    "e.g. 'Swap the rice for salad or extra veg', 'Share it, or have half with raita', 'Choose roti instead (about 20g)'. "
    "Never give tips about calories, oil, fat or salt, and don't repeat the same tip across dishes. "
    "Use null when the dish is already a good choice and there is nothing useful to add. "
    "List at most 40 dishes; if there are more, skip near-duplicates and plain extras (e.g. sauces). "
    "If the photos are not a menu, set is_menu false and dishes to []. "
    "Only include dishes you can actually read - never invent dishes. If you are unsure of a dish, describe it "
    "generically rather than guessing ingredients. Never give medical or insulin dosing advice."
)


class AIVisionService:
    """Wrapper for GPT-5 Vision primary with DeepSeek fallback."""

    def _parse_ingredients(self, content: str) -> list[str]:
        raw = (content or "").strip()
        if not raw:
            return []
        # Normalize common bullet/list formats into a simple list.
        raw = raw.replace("\r", "\n")
        raw = re.sub(r"^[\s\-•*\d.()]+", "", raw, flags=re.MULTILINE)
        parts = [p.strip() for p in re.split(r"[,;\n]+", raw) if p and p.strip()]
        return [p for p in parts if p]

    def __init__(self) -> None:
        self.primary_client = (
            OpenAI(api_key=settings.openai_api_key, organization=settings.openai_organization)
            if settings.openai_api_key
            else None
        )
        self.primary_model = settings.openai_vision_model
        # DeepSeek currently does not support image_url content; disable fallback for vision to avoid 400s.
        self.fallback_client = None
        self.fallback_model = None
        self.enabled = bool(self.primary_client)

    def _call(self, client: OpenAI, model: str, images_b64: list[str], *, timeout_seconds: float) -> str:
        image_parts = [
            {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image_b64}"}}
            for image_b64 in (images_b64 or [])
            if isinstance(image_b64, str) and image_b64.strip()
        ]
        resp = client.chat.completions.create(
            model=model,
            messages=[
                {
                    "role": "system",
                    "content": (
                        "Extract ONLY edible food/drink items from the photo(s). "
                        "Include: produce (e.g., leafy greens), spreads/condiments (e.g., nut butter), "
                        "and packaged drinks/foods by reading labels when visible. "
                        "If a brand/label name is clearly readable, prefer that (e.g., 'unsweetened almond milk', "
                        "'diet soda') instead of a generic category. "
                        "Ignore non-food items (electronics, furniture, tools, etc.). "
                        "If no food/drink items are visible, return an empty string. "
                        "Return a comma-separated list of short item names (no sentences)."
                    ),
                },
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": "Identify ingredients visible across the provided photo(s)."},
                        *image_parts,
                    ],
                },
            ],
            **completion_params(model, temperature=0.2),
            timeout=timeout_seconds,
        )
        return resp.choices[0].message.content or ""

    def _food_scan_call(self, client: OpenAI, model: str, image_b64: str, *, timeout_seconds: float) -> str:
        resp = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": FOOD_SCAN_SYSTEM_PROMPT},
                {
                    "role": "user",
                    "content": [
                        {"type": "text", "text": "Identify this food item and estimate its nutrition."},
                        {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{image_b64}"}},
                    ],
                },
            ],
            **completion_params(model, temperature=0.2),
            timeout=timeout_seconds,
            response_format={"type": "json_object"},
        )
        return resp.choices[0].message.content or "{}"

    def analyze_food_photo(self, image_b64: str, tier: str) -> Dict[str, Any]:
        """Live food-photo scan (not barcode) - identifies the food and estimates
        nutrition. Deliberately single-purpose and separate from analyze_fridge
        (which lists ingredients for recipe generation, not nutrition estimates)."""
        if not self.enabled or not self.primary_client:
            return {"is_food": False, "raw": "vision_unavailable", "model_used": None}

        tier_model = settings.openai_vision_model
        from ..core.constants import TIER_CONFIG  # local import to avoid cycle

        tier_cfg = TIER_CONFIG.get(tier, {})
        if tier_cfg.get("vision_model"):
            tier_model = tier_cfg["vision_model"]

        try:
            content = self._food_scan_call(self.primary_client, tier_model, image_b64, timeout_seconds=25.0)
        except OpenAIError as exc:
            logger.warning("Food photo scan failed: %s", exc)
            return {"is_food": False, "raw": "vision_error", "model_used": tier_model}

        try:
            parsed = json.loads(content)
            if not isinstance(parsed, dict):
                raise ValueError("non-dict JSON response")
        except (json.JSONDecodeError, ValueError):
            logger.warning("Food photo scan returned unparseable JSON: %s", content[:200])
            return {"is_food": False, "raw": "vision_parse_error", "model_used": tier_model}

        parsed["model_used"] = tier_model
        return parsed

    def analyze_menu(self, images_b64: list[str], tier: str) -> Dict[str, Any]:
        """Restaurant menu scan: reads up to 4 pages in one call and estimates carbs per dish."""
        if not self.enabled or not self.primary_client:
            return {"is_menu": False, "raw": "vision_unavailable", "model_used": None}
        from ..core.constants import TIER_CONFIG  # local import to avoid cycle

        model = TIER_CONFIG.get(tier, {}).get("vision_model") or settings.openai_vision_model
        parts = [
            {"type": "image_url", "image_url": {"url": f"data:image/jpeg;base64,{b64}", "detail": "high"}}
            for b64 in images_b64 if isinstance(b64, str) and b64.strip()
        ]
        try:
            resp = self.primary_client.chat.completions.create(
                model=model,
                messages=[
                    {"role": "system", "content": MENU_SCAN_SYSTEM_PROMPT},
                    {"role": "user", "content": [
                        {"type": "text", "text": f"These are {len(parts)} page(s) of one menu, in order."}, *parts,
                    ]},
                ],
                **completion_params(model, temperature=0.2, max_tokens=4000),
                timeout=75.0,
                response_format={"type": "json_object"},
            )
            content = resp.choices[0].message.content or "{}"
        except OpenAIError as exc:
            logger.warning("Menu scan failed: %s", exc)
            return {"is_menu": False, "raw": "vision_error", "model_used": model}
        try:
            parsed = json.loads(content)
            if not isinstance(parsed, dict):
                raise ValueError("non-dict JSON response")
        except (json.JSONDecodeError, ValueError):
            logger.warning("Menu scan returned unparseable JSON: %s", content[:200])
            return {"is_menu": False, "raw": "vision_parse_error", "model_used": model}
        parsed["model_used"] = model
        return parsed

    def analyze_fridge(self, image_b64: str, tier: str) -> Dict[str, Any]:
        if not self.enabled:
            return {"ingredients": [], "raw": "vision_disabled"}

        # Tier-specific model preference
        tier_model = settings.openai_vision_model
        fallback_model = self.fallback_model
        from ..core.constants import TIER_CONFIG  # local import to avoid cycle

        tier_cfg = TIER_CONFIG.get(tier, {})
        if tier_cfg.get("vision_model"):
            tier_model = tier_cfg["vision_model"]
        if tier_cfg.get("vision_model"):
            fallback_model = tier_cfg["vision_model"]

        # Try primary
        if self.primary_client:
            try:
                content = self._call(self.primary_client, tier_model, [image_b64], timeout_seconds=25.0)
                return {"ingredients": self._parse_ingredients(content), "raw": content}
            except OpenAIError as exc:
                logger.warning("Primary vision failed: %s", exc)

        if self.fallback_client and fallback_model:
            try:
                content = self._call(self.fallback_client, fallback_model, image_b64)
                return {"ingredients": [i.strip() for i in content.split(",") if i.strip()], "raw": content}
            except OpenAIError as exc:
                logger.exception("Fallback vision failed")
                return {"ingredients": [], "raw": "vision_fallback_error"}

        # Graceful fallback if nothing worked
        return {"ingredients": [], "raw": "vision_unavailable"}

    def analyze_fridge_batch(self, images_b64: list[str], tier: str) -> Dict[str, Any]:
        if not self.enabled:
            return {"ingredients": [], "raw": "vision_disabled"}

        tier_model = settings.openai_vision_model
        fallback_model = self.fallback_model
        from ..core.constants import TIER_CONFIG  # local import to avoid cycle

        tier_cfg = TIER_CONFIG.get(tier, {})
        if tier_cfg.get("vision_model"):
            tier_model = tier_cfg["vision_model"]
        if tier_cfg.get("vision_model"):
            fallback_model = tier_cfg["vision_model"]

        # One call with multiple images is typically faster and more reliable than multiple sequential calls.
        if self.primary_client:
            try:
                content = self._call(self.primary_client, tier_model, images_b64, timeout_seconds=45.0)
                parsed = self._parse_ingredients(content)
                if parsed:
                    return {"ingredients": parsed, "raw": content}
            except OpenAIError as exc:
                logger.warning("Primary vision batch failed: %s", exc)
            except Exception as exc:  # noqa: BLE001
                logger.warning("Primary vision batch failed: %s", str(exc)[:240])

        # Robust fallback: if the multi-image call fails/returns empty, try per-image calls and merge results.
        merged: list[str] = []
        for img in images_b64 or []:
            if not (isinstance(img, str) and img.strip()):
                continue
            try:
                if not self.primary_client:
                    continue
                content = self._call(self.primary_client, tier_model, [img], timeout_seconds=25.0)
                merged.extend(self._parse_ingredients(content))
            except Exception:
                continue

        if merged:
            seen: set[str] = set()
            unique: list[str] = []
            for item in merged:
                key = (item or "").strip().lower()
                if not key or key in seen:
                    continue
                seen.add(key)
                unique.append(item)
            return {"ingredients": unique, "raw": "per_image_fallback"}

        if self.fallback_client and fallback_model:
            try:
                content = self._call(self.fallback_client, fallback_model, images_b64, timeout_seconds=35.0)
                return {"ingredients": self._parse_ingredients(content), "raw": content}
            except OpenAIError as exc:
                logger.exception("Fallback vision batch failed")
                return {"ingredients": [], "raw": "vision_fallback_error"}

        return {"ingredients": [], "raw": "vision_unavailable"}
