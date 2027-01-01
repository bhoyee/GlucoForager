"""Public contact form.

Spam protection, all free and invisible to real visitors:
- a hidden "website" field that only bots fill in (honeypot);
- a signed form token from GET /contact/token: messages sent without one, or less
  than a few seconds after the form loaded, are dropped quietly;
- content checks for link spam and markup;
- limits per connection and per email address.
"""

import hashlib
import hmac
import re
import time

from fastapi import APIRouter, HTTPException, Request
from pydantic import BaseModel, EmailStr, Field, ValidationError

from ...core.config import settings
from ...services.cache_service import CacheService
from ...services.email_service import send_contact_form_email

router = APIRouter(prefix="/contact", tags=["contact"])
cache = CacheService()

CONTACT_RATE_LIMIT_PER_HOUR = 5
CONTACT_EMAIL_LIMIT_PER_HOUR = 3
MIN_FILL_SECONDS = 3
TOKEN_MAX_AGE_SECONDS = 2 * 60 * 60
MAX_LINKS = 2

_LINK = re.compile(r"(https?://|www\.)", re.I)
_MARKUP = re.compile(r"(\[url[=\]]|\[link[=\]]|<a\s|</a>|<script)", re.I)


class ContactPayload(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    email: EmailStr
    subject: str = Field("", max_length=120)
    message: str = Field(..., min_length=1, max_length=5000)
    # Honeypot - hidden in the form; real visitors never fill it.
    website: str | None = Field(None, max_length=200)
    token: str | None = Field(None, max_length=200)


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    real_ip = request.headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip()[:64]
    return (request.client.host if request.client else "unknown")[:64]


def _sign(ts: int) -> str:
    return hmac.new(settings.secret_key.encode(), f"contact-form:{ts}".encode(), hashlib.sha256).hexdigest()[:32]


def make_token(now: float | None = None) -> str:
    ts = int(now if now is not None else time.time())
    return f"{ts}.{_sign(ts)}"


def token_age(token: str | None, now: float | None = None) -> float | None:
    """Seconds since the token was issued, or None if it's missing or forged."""
    try:
        ts_text, sig = (token or "").split(".", 1)
        ts = int(ts_text)
    except ValueError:
        return None
    if not hmac.compare_digest(sig, _sign(ts)):
        return None
    return (now if now is not None else time.time()) - ts


def content_problem(payload: ContactPayload) -> str | None:
    """A message a real person can fix, or None if the content looks fine."""
    if _LINK.search(payload.name):
        return "Please enter your name without a web address."
    if len(payload.message.strip()) < 10:
        return "Please tell us a little more in your message."
    if _MARKUP.search(payload.message):
        return "Please send your message as plain text, without HTML or link codes."
    if len(_LINK.findall(payload.message)) > MAX_LINKS:
        return f"Please include no more than {MAX_LINKS} links in your message."
    return None


@router.get("/token")
def contact_token():
    return {"token": make_token()}


@router.post("", status_code=200)
async def submit_contact_form(request: Request):
    try:
        raw = await request.json()
        payload = ContactPayload.model_validate(raw)
    except ValidationError:
        raise HTTPException(status_code=422, detail="Please fill in your name, email, and a message.") from None
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid request") from None

    # Bots: pretend it worked so they learn nothing.
    if payload.website and payload.website.strip():
        return {"ok": True}
    age = token_age(payload.token)
    if age is None or age < MIN_FILL_SECONDS:
        return {"ok": True}
    if age > TOKEN_MAX_AGE_SECONDS:
        raise HTTPException(status_code=400, detail="This form has expired. Please refresh the page and send your message again.")

    problem = content_problem(payload)
    if problem:
        raise HTTPException(status_code=422, detail=problem)

    ip = _client_ip(request)
    if cache.incr(f"contact:ip:{ip}", ttl_seconds=60 * 60) > CONTACT_RATE_LIMIT_PER_HOUR:
        raise HTTPException(status_code=429, detail="Too many messages sent. Please try again later.")
    email_key = hashlib.sha256(str(payload.email).lower().encode()).hexdigest()[:24]
    if cache.incr(f"contact:email:{email_key}", ttl_seconds=60 * 60) > CONTACT_EMAIL_LIMIT_PER_HOUR:
        raise HTTPException(status_code=429, detail="Too many messages sent. Please try again later.")

    try:
        send_contact_form_email(
            name=payload.name.strip(),
            email=str(payload.email),
            subject=payload.subject,
            message=payload.message.strip(),
        )
    except Exception:
        raise HTTPException(
            status_code=502,
            detail="Unable to send your message right now. Please email hello@glucoforager.com directly.",
        ) from None

    return {"ok": True}
