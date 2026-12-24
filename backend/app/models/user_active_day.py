from sqlalchemy import Column, Date, ForeignKey, Integer

from ..database import Base


class UserActiveDay(Base):
    """One row per user per UTC day they used the app (any signed-in request). Kept forever
    (two small columns), unlike user_activity_events which is trimmed after 60 days, so the
    admin retention page can follow every signup week."""

    __tablename__ = "user_active_days"

    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    day = Column(Date, primary_key=True, index=True)
