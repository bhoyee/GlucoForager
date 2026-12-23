from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from ..admin_dependencies import require_staff_permission
from ...database import get_db
from ...models.staff_user import StaffUser
from ...services.retention_service import build_retention_report

router = APIRouter(prefix="/admin/retention", tags=["admin-retention"])


@router.get("")
def get_retention(
    weeks: int = Query(12, ge=4, le=52),
    db: Session = Depends(get_db),
    current_staff: StaffUser = Depends(require_staff_permission("users.read")),  # noqa: ARG001
) -> dict:
    return build_retention_report(db, weeks=weeks)
