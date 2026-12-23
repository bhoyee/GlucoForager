from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy.orm import Session

from ..admin_dependencies import require_staff_permission
from ...database import get_db
from ...models.staff_user import StaffUser
from ...services import engagement_service as es

router = APIRouter(prefix="/admin/engagement", tags=["admin-engagement"])


class EngagementSettingsPayload(BaseModel):
    comeback_enabled: bool | None = None
    weekly_recap_enabled: bool | None = None


def _previews() -> dict:
    return {
        "comeback": [
            {"stage": "d3", "when": "Day 3-5 after signup, not opened for 2 days, at 12:00 their time",
             "push": es.comeback_push("d3"),
             "push_with_meal": es.comeback_push("d3", {"name": "Jollof rice", "carbs": 62}),
             "email": es.comeback_email("d3", "Sam Taylor")},
            {"stage": "d7", "when": "Day 7-9 after signup, not opened for 3 days, at 12:00 their time",
             "push": es.comeback_push("d7"),
             "email": es.comeback_email("d7", "Sam Taylor")},
        ],
        "weekly_recap": {
            "when": "Sundays at 6 pm their time, only if they logged something that week",
            "push": es.weekly_recap_push(9, 41, 6, 5),
        },
    }


def _payload(db: Session) -> dict:
    return {**es.get_engagement_settings(db), "previews": _previews(), "sent_last_30_days": es.engagement_stats(db)}


@router.get("")
def get_engagement(
    db: Session = Depends(get_db),
    current_staff: StaffUser = Depends(require_staff_permission("users.read")),  # noqa: ARG001
) -> dict:
    return _payload(db)


@router.put("")
def update_engagement(
    payload: EngagementSettingsPayload,
    db: Session = Depends(get_db),
    current_staff: StaffUser = Depends(require_staff_permission("users.write")),  # noqa: ARG001
) -> dict:
    es.update_engagement_settings(
        db, comeback_enabled=payload.comeback_enabled, weekly_recap_enabled=payload.weekly_recap_enabled
    )
    return _payload(db)
