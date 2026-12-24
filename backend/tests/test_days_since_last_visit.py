"""Profile's days_since_last_visit (the app re-asks for notifications after 30+ days away)."""

import os
import unittest
from datetime import datetime, timedelta


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class DaysSinceLastVisitTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.database import Base, SessionLocal, engine
        from app.models.user import User
        from app.models.user_active_day import UserActiveDay

        Base.metadata.create_all(engine)
        self.User, self.Day = User, UserActiveDay
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self.addCleanup(self._wipe)
        self._wipe()
        self.user = User(email="away-1@test.local", hashed_password="x")
        self.db.add(self.user)
        self.db.commit()

    def _wipe(self):
        ids = [u.id for u in self.db.query(self.User).filter(self.User.email.like("away-%"))]
        if ids:
            self.db.query(self.Day).filter(self.Day.user_id.in_(ids)).delete(synchronize_session=False)
            self.db.query(self.User).filter(self.User.id.in_(ids)).delete(synchronize_session=False)
            self.db.commit()

    def test_counts_from_last_earlier_day_ignoring_today(self):
        from app.api.endpoints.user import _days_since_last_visit

        today = datetime.utcnow().date()
        self.assertIsNone(_days_since_last_visit(self.db, self.user.id))
        for d in (today - timedelta(days=51), today - timedelta(days=60), today):
            self.db.add(self.Day(user_id=self.user.id, day=d))
        self.db.commit()
        self.assertEqual(_days_since_last_visit(self.db, self.user.id), 51)


if __name__ == "__main__":
    unittest.main()
