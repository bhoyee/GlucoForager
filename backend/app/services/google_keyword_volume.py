"""Read historical Keyword Planner estimates for Google Search in each target market."""

import logging
import re

import httpx

from ..core.config import settings

logger = logging.getLogger(__name__)
MARKETS = {"US": "2840", "UK": "2826"}


def _account_ids() -> tuple[str, str]:
    return tuple(value.strip().replace("-", "") for value in (
        settings.google_ads_customer_id, settings.google_ads_login_customer_id,
    ))


def configured() -> bool:
    customer, manager = _account_ids()
    return (
        bool(re.fullmatch(r"[0-9]{10}", customer))
        and (not manager or bool(re.fullmatch(r"[0-9]{10}", manager)))
        and bool(re.fullmatch(r"v[0-9]+", settings.google_ads_api_version))
        and all(value.strip() for value in (
            settings.google_ads_client_id,
            settings.google_ads_client_secret, settings.google_ads_refresh_token,
        ))
    )


def keyword_volume(client: httpx.Client, keywords: list[str]) -> dict[str, dict[str, int]]:
    if not keywords or not configured():
        return {}
    try:
        response = client.post("https://oauth2.googleapis.com/token", data={
            "grant_type": "refresh_token",
            "client_id": settings.google_ads_client_id.strip(),
            "client_secret": settings.google_ads_client_secret.strip(),
            "refresh_token": settings.google_ads_refresh_token.strip(),
        }, follow_redirects=False)
        response.raise_for_status()
        access_token = response.json()["access_token"]
    except (httpx.HTTPError, ValueError, KeyError, TypeError):
        logger.warning("Google Ads token refresh failed; proceeding with other research sources")
        return {}

    customer, manager = _account_ids()
    headers = {"Authorization": f"Bearer {access_token}"}
    if manager:
        headers["login-customer-id"] = manager
    url = f"https://googleads.googleapis.com/{settings.google_ads_api_version}/customers/{customer}:generateKeywordHistoricalMetrics"
    requested = {keyword.casefold().strip() for keyword in keywords}
    volumes = {}
    for market, target in MARKETS.items():
        try:
            response = client.post(url, headers=headers, json={
                "keywords": keywords,
                "geoTargetConstants": [f"geoTargetConstants/{target}"],
                "language": "languageConstants/1000",
                "keywordPlanNetwork": "GOOGLE_SEARCH",
            }, follow_redirects=False)
            response.raise_for_status()
            rows = response.json().get("results", [])
            for row in rows:
                value = (row.get("keywordMetrics") or {}).get("avgMonthlySearches")
                if value is None:
                    continue
                volume = int(value)
                if volume < 0:
                    continue
                for term in [row.get("text") or "", *row.get("closeVariants", [])]:
                    key = term.casefold().strip()
                    if key in requested:
                        volumes.setdefault(key, {})[market] = volume
        except (httpx.HTTPError, ValueError, KeyError, TypeError, AttributeError):
            logger.warning("Google Ads historical metrics unavailable for %s; proceeding with available data", market)
    return volumes
