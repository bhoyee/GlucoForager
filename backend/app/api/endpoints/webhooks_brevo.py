import hmac
import logging

from fastapi import APIRouter, Depends, Header, HTTPException, Query, Request, status
from sqlalchemy.orm import Session

from ...core.config import settings
from ...database import get_db
from ...services.brevo_events import apply_webhook

router = APIRouter(prefix="/webhooks/brevo", tags=["webhooks-brevo"])
logger = logging.getLogger("glucoforager.webhooks.brevo")


def _authorized(token: str | None, authorization: str | None) -> bool:
    expected = settings.brevo_webhook_token
    if not expected:
        return False
    given = token or ""
    if not given and authorization and authorization.lower().startswith("bearer "):
        given = authorization[7:].strip()
    return bool(given) and hmac.compare_digest(given.encode("utf-8"), expected.encode("utf-8"))


@router.post("", status_code=200)
async def brevo_webhook(
    request: Request,
    db: Session = Depends(get_db),
    token: str | None = Query(None),
    authorization: str | None = Header(None),
):
    """Brevo's transactional webhook: delivered, bounces, blocked, spam complaints.
    Set its URL to /api/webhooks/brevo?token=<BREVO_WEBHOOK_TOKEN>."""
    if not _authorized(token, authorization):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid webhook token")
    try:
        payload = await request.json()
    except Exception:
        return {"ok": True, "handled": 0}
    return {"ok": True, "handled": apply_webhook(db, payload)}
