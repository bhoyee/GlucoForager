"""Free website carb checker: public, no signup. Limits live in carb_checker_service."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from ...database import get_db
from ...services import carb_checker_service as ccs
from ...services.cache_service import CacheService

router = APIRouter(prefix="/public/carb-check", tags=["public-carb-checker"])
_cache = CacheService()


class CarbCheckPayload(BaseModel):
    meal: str = Field("", max_length=400)
    # Hidden form field: people never see it, simple bots fill it in.
    website: str | None = Field(None, max_length=200)


class AppClickPayload(BaseModel):
    platform: str | None = Field(None, max_length=20)


def _ip(request: Request) -> str | None:
    return request.client.host if request.client else None


@router.post("")
def carb_check(payload: CarbCheckPayload, request: Request, db: Session = Depends(get_db)) -> dict:
    try:
        return ccs.check_meal(db, ip=_ip(request), meal=payload.meal, trap=payload.website)
    except ccs.CheckRefused as refused:
        raise HTTPException(status_code=refused.status, detail={"code": refused.code, "message": refused.message})


@router.post("/app-click")
def app_click(payload: AppClickPayload, request: Request, db: Session = Depends(get_db)) -> dict:  # noqa: ARG001
    # Counted at most 5 times a day per visitor, so the figure can't be inflated.
    visitor = ccs._visitor(_ip(request))
    if _cache.incr(f"carb_checker:click:{visitor}", ttl_seconds=24 * 3600) <= 5:
        ccs.record_app_click(db)
    return {"ok": True}


@router.get("/examples")
def examples(db: Session = Depends(get_db)) -> dict:
    return {"enabled": ccs.get_settings(db)["enabled"], "examples": ccs.examples(),
            "per_visitor_per_day": ccs.PER_VISITOR_PER_DAY, "max_chars": ccs.MAX_CHARS}
