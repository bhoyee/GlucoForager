import base64
import logging

from fastapi import APIRouter, Depends, Query, Request, Response
from fastapi.responses import RedirectResponse
from sqlalchemy.orm import Session

from ...core.config import settings
from ...database import get_db
from ...services.email_tracking import record_click, record_open, valid_click, valid_open

# Public: these URLs are inside sent emails. Kept short, and never mention tracking,
# because spam filters and ad blockers look for that.
router = APIRouter(prefix="/e", tags=["email-tracking"])
logger = logging.getLogger(__name__)

_PIXEL = base64.b64decode("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7")
_NO_STORE = {"Cache-Control": "no-store, max-age=0", "X-Robots-Tag": "noindex"}


@router.get("/o/{delivery_id}/{sig}.gif", include_in_schema=False)
def email_open(delivery_id: int, sig: str, db: Session = Depends(get_db)):
    if valid_open(delivery_id, sig):
        try:
            record_open(db, delivery_id)
        except Exception:
            db.rollback()
            logger.exception("Recording an email open failed delivery_id=%s", delivery_id)
    return Response(content=_PIXEL, media_type="image/gif", headers=_NO_STORE)


@router.api_route("/c/{delivery_id}/{sig}", methods=["GET", "HEAD"], include_in_schema=False)
def email_click(
    request: Request, delivery_id: int, sig: str, u: str = Query("", max_length=4000), db: Session = Depends(get_db)
):
    # Only links we signed are followed, so this can't be used to redirect people elsewhere.
    if not valid_click(delivery_id, sig, u):
        return RedirectResponse(settings.site_url, status_code=302, headers=_NO_STORE)
    if request.method == "GET":  # HEAD is a link checker, not a person
        try:
            record_click(db, delivery_id, u)
        except Exception:
            # The reader must reach the page even if recording fails.
            db.rollback()
            logger.exception("Recording an email click failed delivery_id=%s", delivery_id)
    return RedirectResponse(u, status_code=302, headers=_NO_STORE)
