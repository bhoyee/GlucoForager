from __future__ import annotations

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ..admin_dependencies import require_staff_permission
from ...database import get_db
from ...models.staff_user import StaffUser
from ...services import carb_checker_service as ccs

router = APIRouter(prefix="/admin/carb-checker", tags=["admin-carb-checker"])


class CarbCheckerSettingsPayload(BaseModel):
    enabled: bool | None = None
    daily_cap: int | None = Field(None, ge=0, le=ccs.MAX_DAILY_CAP)


def _payload(db: Session) -> dict:
    return {**ccs.get_settings(db), "per_visitor_per_day": ccs.PER_VISITOR_PER_DAY, "stats": ccs.stats(db)}


@router.get("")
def get_carb_checker(
    db: Session = Depends(get_db),
    current_staff: StaffUser = Depends(require_staff_permission("users.read")),  # noqa: ARG001
) -> dict:
    return _payload(db)


@router.put("")
def update_carb_checker(
    payload: CarbCheckerSettingsPayload,
    db: Session = Depends(get_db),
    current_staff: StaffUser = Depends(require_staff_permission("users.write")),  # noqa: ARG001
) -> dict:
    ccs.update_settings(db, enabled=payload.enabled, daily_cap=payload.daily_cap)
    return _payload(db)
