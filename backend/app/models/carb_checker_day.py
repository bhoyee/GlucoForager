from sqlalchemy import Column, Date, Integer

from ..database import Base


class CarbCheckerDay(Base):
    """Daily counts for the free website carb checker (/carb-checker): how often it was used,
    how many of those needed a new AI call (the cost, and what the daily cap limits), how many
    were turned away by a limit, and how many "Get the app" taps followed."""

    __tablename__ = "carb_checker_days"

    day = Column(Date, primary_key=True)
    checks = Column(Integer, nullable=False, default=0, server_default="0")
    ai_calls = Column(Integer, nullable=False, default=0, server_default="0")
    limited = Column(Integer, nullable=False, default=0, server_default="0")
    app_clicks = Column(Integer, nullable=False, default=0, server_default="0")
