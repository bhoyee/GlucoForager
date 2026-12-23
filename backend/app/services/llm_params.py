"""Builds the right chat-completion settings for the model in use.

Newer "thinking" models (gpt-5.x, gpt-6.x, o-series) reject temperature and max_tokens: they take
reasoning_effort and max_completion_tokens instead, and their thinking counts against that limit.
Older models (gpt-4o, gpt-4.1, deepseek) take temperature and max_tokens.
"""
from __future__ import annotations

from typing import Any

# Main model for every user-facing AI feature, free and paid. Chosen Dec 2026 on a 21-photo test:
# 21/21 carbs in range vs 19/21 for gpt-4o, same cost per scan.
from ..core.constants import MAIN_MODEL  # noqa: F401  (re-exported)

_REASONING_PREFIXES = ("gpt-5", "gpt-6", "o1", "o3", "o4")
THINKING_HEADROOM_TOKENS = 2000


def is_reasoning_model(model: str | None) -> bool:
    return str(model or "").strip().lower().startswith(_REASONING_PREFIXES)


def completion_params(
    model: str | None,
    *,
    temperature: float | None = None,
    max_tokens: int | None = None,
    reasoning_effort: str = "low",
) -> dict[str, Any]:
    if is_reasoning_model(model):
        params: dict[str, Any] = {"reasoning_effort": reasoning_effort}
        if max_tokens:
            params["max_completion_tokens"] = int(max_tokens) + THINKING_HEADROOM_TOKENS
        return params
    params = {}
    if temperature is not None:
        params["temperature"] = float(temperature)
    if max_tokens:
        params["max_tokens"] = int(max_tokens)
    return params
