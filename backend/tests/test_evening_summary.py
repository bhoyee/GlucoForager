"""Evening summary push: right local time, right message, once a day. Needs TEST_DATABASE_URL."""

import os
import unittest
from datetime import date, datetime, timedelta
from types import SimpleNamespace
from unittest import mock


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class EveningSummaryTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.database import Base, SessionLocal, engine
        from app.models.glucose_reading import GlucoseReading
        from app.models.meal_log_entry import MealLogEntry
        from app.models.push_token import PushToken
        from app.models.user import User
        from app.services import evening_summary

        Base.metadata.create_all(engine)
        self.es, self.Meal, self.Reading, self.Token, self.User = evening_summary, MealLogEntry, GlucoseReading, PushToken, User
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self._wipe()
        self.addCleanup(self._wipe)
        # New York in winter: 5 hours behind UTC. 20:40 local on 21 Dec = 01:40 UTC on 22 Dec.
        self.user = User(email="evening@test.local", hashed_password="x", utc_offset_minutes=-300, blood_sugar_profile="type_2")
        self.db.add(self.user)
        self.db.commit()
        self.db.add(self.Token(user_id=self.user.id, provider="expo", token="ExponentPushToken[evening]", enabled=True))
        self.db.commit()
        self.now = datetime(2026, 12, 22, 1, 40)
        self.local_midnight_utc = datetime(2026, 12, 21, 5, 0)
        self.sent = []
        p = mock.patch.object(
            evening_summary,
            "send_expo_push_messages",
            lambda msgs: (self.sent.extend(msgs), SimpleNamespace(success_count=len(msgs)))[1],
        )
        p.start()
        self.addCleanup(p.stop)

    def _wipe(self):
        ids = [u.id for u in self.db.query(self.User).filter(self.User.email == "evening@test.local")]
        if ids:
            for model in (self.Meal, self.Reading, self.Token):
                self.db.query(model).filter(model.user_id.in_(ids)).delete(synchronize_session=False)
            self.db.query(self.User).filter(self.User.id.in_(ids)).delete(synchronize_session=False)
            self.db.commit()

    def meal(self, hours_after_midnight, carbs, days_ago=0):
        when = self.local_midnight_utc - timedelta(days=days_ago) + timedelta(hours=hours_after_midnight)
        self.db.add(self.Meal(user_id=self.user.id, description="meal", carbs_g=carbs, logged_at=when))
        self.db.commit()

    def test_summary_for_a_logged_day(self):
        self.meal(8, 30)
        self.meal(13, 52)
        self.meal(2, 20, days_ago=1)
        self.db.add(self.Reading(user_id=self.user.id, value_mg_dl=110, context="before_meal", logged_at=self.local_midnight_utc + timedelta(hours=12)))
        self.db.commit()
        msg = self.es.build_message(self.db, self.user, self.now)
        self.assertEqual(msg["title"], "Today: 82 g carbs, 48 g under your goal")
        self.assertEqual(msg["body"], "2 meals logged · 1 of 1 glucose reading on target · 2-day streak.")
        self.assertEqual(msg["screen"], "FoodLog")

    def test_streak_reminder_when_nothing_logged(self):
        self.meal(9, 40, days_ago=1)
        self.meal(9, 40, days_ago=2)
        msg = self.es.build_message(self.db, self.user, self.now)
        self.assertEqual(msg["title"], "Your 2-day streak ends tonight")

    def test_nothing_when_no_log_and_no_streak(self):
        self.assertIsNone(self.es.build_message(self.db, self.user, self.now))

    def test_sent_once_in_the_local_evening(self):
        self.meal(8, 30)
        self.assertEqual(self.es.run_evening_summary_job(self.now - timedelta(hours=2)), {"users": 0, "sent": 0})
        self.assertEqual(self.es.run_evening_summary_job(self.now)["sent"], 1)
        self.assertEqual(self.sent[0]["data"], {"kind": "evening_summary", "deeplink": "FoodLog"})
        self.assertEqual(self.es.run_evening_summary_job(self.now + timedelta(minutes=15))["sent"], 0)
        self.db.expire_all()
        self.assertEqual(self.db.get(self.User, self.user.id).evening_summary_sent_on, date(2026, 12, 21))

    def test_respects_opt_out(self):
        self.meal(8, 30)
        self.user.evening_summary_enabled = False
        self.db.commit()
        self.assertEqual(self.es.run_evening_summary_job(self.now)["sent"], 0)


if __name__ == "__main__":
    unittest.main()
