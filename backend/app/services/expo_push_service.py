from __future__ import annotations

from dataclasses import dataclass, field

import httpx

from ..core.config import settings


@dataclass
class ExpoPushResult:
    success_count: int
    failure_count: int
    failures: list[dict]
    # One per message, in order: Expo's ticket ({"status": "ok", "id": ...} or an error).
    tickets: list[dict] = field(default_factory=list)


def _chunk(items: list, size: int) -> list[list]:
    return [items[i : i + size] for i in range(0, len(items), size)]


def send_expo_push_messages(messages: list[dict], timeout_seconds: float = 15.0) -> ExpoPushResult:
    """
    Send messages via Expo push gateway.

    Each message should include at minimum: { "to": "<ExponentPushToken[...]>" , "title": "...", "body": "..." }
    """
    if not messages:
        return ExpoPushResult(success_count=0, failure_count=0, failures=[])

    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if settings.expo_push_access_token:
        headers["Authorization"] = f"Bearer {settings.expo_push_access_token}"

    success = 0
    failure = 0
    failures: list[dict] = []
    all_tickets: list[dict] = []

    with httpx.Client(timeout=timeout_seconds) as client:
        for batch in _chunk(messages, 100):
            try:
                response = client.post(settings.expo_push_endpoint, json=batch, headers=headers)
            except Exception as exc:  # noqa: BLE001
                failure += len(batch)
                failures.append({"error": f"Expo request failed: {exc}", "count": len(batch)})
                all_tickets.extend({"status": "error", "message": f"Expo request failed: {exc}"} for _ in batch)
                continue

            data = {}
            try:
                data = response.json()
            except Exception:  # noqa: BLE001
                data = {}

            tickets = data.get("data")
            if not response.is_success or not isinstance(tickets, list):
                failure += len(batch)
                error = data.get("errors") or data.get("message") or f"Expo push error HTTP {response.status_code}"
                failures.append({"error": error, "count": len(batch)})
                all_tickets.extend({"status": "error", "message": str(error)} for _ in batch)
                continue

            all_tickets.extend(t if isinstance(t, dict) else {"status": "error"} for t in tickets[: len(batch)])
            all_tickets.extend({"status": "error", "message": "No ticket returned"} for _ in batch[len(tickets):])

            for i, ticket in enumerate(tickets):
                if isinstance(ticket, dict) and ticket.get("status") == "ok":
                    success += 1
                    continue

                failure += 1
                failures.append(
                    {
                        "index": i,
                        "to": batch[i].get("to") if i < len(batch) else None,
                        "error": (ticket.get("message") if isinstance(ticket, dict) else None)
                        or "Expo ticket error",
                        "details": ticket.get("details") if isinstance(ticket, dict) else None,
                    }
                )

    return ExpoPushResult(success_count=success, failure_count=failure, failures=failures, tickets=all_tickets)


RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts"


def get_expo_receipts(ticket_ids: list[str], timeout_seconds: float = 20.0) -> dict[str, dict]:
    """Whether Apple/Google accepted each notification, keyed by ticket id. Expo keeps
    receipts for about a day and only has them a few minutes after sending; ids it has
    no receipt for yet are simply missing from the result."""
    headers = {"Content-Type": "application/json", "Accept": "application/json"}
    if settings.expo_push_access_token:
        headers["Authorization"] = f"Bearer {settings.expo_push_access_token}"
    out: dict[str, dict] = {}
    with httpx.Client(timeout=timeout_seconds) as client:
        for batch in _chunk([i for i in ticket_ids if i], 1000):
            response = client.post(RECEIPTS_URL, json={"ids": batch}, headers=headers)
            response.raise_for_status()
            data = (response.json() or {}).get("data") or {}
            out.update({k: v for k, v in data.items() if isinstance(v, dict)})
    return out

