"""Logging streak on Home: days in a row with a meal or glucose reading, in local days.
Needs TEST_DATABASE_URL."""

import os
import unittest
from datetime import datetime, timedelta


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class LoggingStreakTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.api.endpoints.app_health_log import logging_streak_days
        from app.database import Base, SessionLocal, engine
        from app.models.glucose_reading import GlucoseReading
        from app.models.meal_log_entry import MealLogEntry
        from app.models.user import User

        Base.metadata.create_all(engine)
        self.streak, self.Meal, self.Reading = logging_streak_days, MealLogEntry, GlucoseReading
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self.db.query(User).filter(User.email == "streak@test.local").delete()
        self.user = User(email="streak@test.local", hashed_password="x")
        self.db.add(self.user)
        self.db.commit()
        self.addCleanup(self._cleanup)
        # Local midnight for a user 5 hours behind UTC, as the app sends it.
        self.today = datetime(2026, 12, 20, 5, 0)

    def _cleanup(self):
        self.db.query(self.Meal).filter(self.Meal.user_id == self.user.id).delete()
        self.db.query(self.Reading).filter(self.Reading.user_id == self.user.id).delete()
        self.db.delete(self.user)
        self.db.commit()

    def meal(self, days_ago, hour=8):
        when = self.today - timedelta(days=days_ago) + timedelta(hours=hour)
        self.db.add(self.Meal(user_id=self.user.id, description="eggs", logged_at=when))
        self.db.commit()

    def test_counts_consecutive_days_including_today(self):
        for d in (0, 1, 2):
            self.meal(d)
        self.meal(4)
        self.assertEqual(self.streak(self.db, self.user.id, self.today), 3)

    def test_not_lost_before_logging_today(self):
        self.meal(1)
        self.meal(2)
        self.assertEqual(self.streak(self.db, self.user.id, self.today), 2)

    def test_broken_streak_and_glucose_counts(self):
        self.meal(2)
        self.assertEqual(self.streak(self.db, self.user.id, self.today), 0)
        self.db.add(self.Reading(user_id=self.user.id, value_mg_dl=110, logged_at=self.today + timedelta(hours=1)))
        self.db.commit()
        self.assertEqual(self.streak(self.db, self.user.id, self.today), 1)

    def test_uses_local_days_not_utc_days(self):
        # 23:30 local yesterday is 04:30 UTC today: still yesterday for this user.
        self.db.add(self.Meal(user_id=self.user.id, description="late snack", logged_at=self.today - timedelta(minutes=30)))
        self.db.commit()
        self.assertEqual(self.streak(self.db, self.user.id, self.today), 1)
        self.meal(0)
        self.assertEqual(self.streak(self.db, self.user.id, self.today), 2)


if __name__ == "__main__":
    unittest.main()
