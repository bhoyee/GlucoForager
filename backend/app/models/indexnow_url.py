from sqlalchemy import Column, DateTime, String

from ..database import Base


class IndexNowUrl(Base):
    """A public page already reported to search engines through IndexNow, and the version
    reported, so a page is only sent again when it is new, changed or removed."""

    __tablename__ = "indexnow_urls"

    url = Column(String, primary_key=True)
    # When the page was last changed, as reported. Null once it was reported as removed.
    last_modified = Column(DateTime, nullable=True)
    submitted_at = Column(DateTime, nullable=False)
