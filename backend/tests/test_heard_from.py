"""'How did you hear about us?': saved per user, validated, counted for admin. Needs TEST_DATABASE_URL."""

import os
import unittest


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class HeardFromTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.api.endpoints import admin, app_region
        from app.database import Base, SessionLocal, engine
        from app.models.user import User

        Base.metadata.create_all(engine)
        self.admin, self.region, self.User = admin, app_region, User
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self._wipe()
        self.addCleanup(self._wipe)
        self.user = User(email="heard@test.local", hashed_password="x")
        self.db.add(self.user)
        self.db.commit()

    def _wipe(self):
        self.db.query(self.User).filter(self.User.email.like("heard%@test.local")).delete(synchronize_session=False)
        self.db.commit()

    def answer(self, source, other=None):
        payload = self.region.HeardFromAnswer(source=source, other=other)
        return self.region.set_heard_from(payload, db=self.db, current_user=self.user)

    def test_saves_a_choice(self):
        self.assertEqual(self.answer("TikTok"), {"heard_from": "tiktok"})
        self.db.refresh(self.user)
        self.assertEqual(self.user.heard_from, "tiktok")
        self.assertIsNone(self.user.heard_from_other)
        self.assertIsNotNone(self.user.heard_from_at)
        self.assertEqual(self.region.get_heard_from(current_user=self.user)["heard_from"], "tiktok")

    def test_other_keeps_text_and_other_choices_drop_it(self):
        self.answer("other", "  A diabetes nurse  ")
        self.assertEqual(self.user.heard_from_other, "A diabetes nurse")
        self.answer("friend", "ignored")
        self.assertIsNone(self.user.heard_from_other)

    def test_rejects_unknown_choice(self):
        from fastapi import HTTPException

        with self.assertRaises(HTTPException):
            self.answer("billboard")

    def test_admin_summary_counts(self):
        self.answer("google")
        other = self.User(email="heard2@test.local", hashed_password="x")
        self.db.add(other)
        self.db.commit()
        counts = self.admin.users_heard_from_summary(db=self.db, current_admin=None)["counts"]
        self.assertGreaterEqual(counts.get("google", 0), 1)
        self.assertGreaterEqual(counts.get("not_answered", 0), 1)


if __name__ == "__main__":
    unittest.main()
