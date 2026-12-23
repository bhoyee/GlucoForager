"""Admin feature-usage summary: counts real feature uses (not raw event rows).
Needs a real database: set TEST_DATABASE_URL (a throwaway Postgres)."""

import os
import unittest
from datetime import datetime, timedelta


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class FeatureUsageTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        from sqlalchemy import create_engine
        from sqlalchemy.orm import sessionmaker

        from app.database import Base
        import app.models  # noqa: F401

        cls.engine = create_engine(os.environ["TEST_DATABASE_URL"])
        Base.metadata.create_all(cls.engine)
        cls.Session = sessionmaker(bind=cls.engine)

    def setUp(self):
        from app.models.user import User
        from app.models.user_activity_event import UserActivityEvent

        self.db = self.Session()
        self.db.query(UserActivityEvent).delete()
        stamp = str(datetime.utcnow().timestamp())
        self.u1 = User(email=f"fu1{stamp}@example.com", hashed_password="x", public_id=f"fu1{stamp}")
        self.u2 = User(email=f"fu2{stamp}@example.com", hashed_password="x", public_id=f"fu2{stamp}")
        self.db.add_all([self.u1, self.u2])
        self.db.commit()

        now = datetime.utcnow()
        last_week = now - timedelta(days=9)

        def ev(user, event_type, when, meta=None):
            self.db.add(UserActivityEvent(user_id=user.id, event_type=event_type, label="x", metadata_json=meta, created_at=when))

        # One recipe generation = started + running + completed: must count once.
        for t in ("recipe_generation.started", "recipe_generation.running", "recipe_generation.completed"):
            ev(self.u1, t, now)
        ev(self.u2, "recipe_generation.started", now)
        # GlucoGuide via ai.request; recipe images must not count as anything.
        ev(self.u1, "ai.request", now, {"request_type": "agent"})
        ev(self.u1, "ai.request", now, {"request_type": "recipe_image"})
        ev(self.u1, "barcode.scanned", now, {"found": True})
        ev(self.u2, "ai.request", now, {"request_type": "menu_scan"})
        self.db.add(UserActivityEvent(user_id=self.u1.id, event_type="ai.request", label="Used meal_estimate AI", metadata_json={"request_type": "meal_estimate"}, created_at=now))
        ev(self.u1, "push_token.updated", now)
        # Previous period: one recipe generation.
        ev(self.u1, "recipe_generation.started", last_week)
        self.db.commit()

    def tearDown(self):
        self.db.close()

    def test_counts_features_not_raw_events(self):
        from app.api.endpoints.admin_user_activity import feature_usage

        data = feature_usage(days=7, db=self.db, current_staff=None)
        by_key = {f["key"]: f for f in data["features"]}

        self.assertEqual(by_key["recipes"]["uses"], 2)
        self.assertEqual(by_key["recipes"]["users"], 2)
        self.assertEqual(by_key["recipes"]["prev_uses"], 1)
        self.assertEqual(by_key["recipes"]["change_pct"], 100)
        self.assertEqual(by_key["glucoguide"]["uses"], 1)
        self.assertEqual(by_key["barcode"]["uses"], 1)
        self.assertEqual(by_key["menu_scan"]["uses"], 1)
        self.assertEqual(by_key["menu_scan"]["users"], 1)
        self.assertEqual(by_key["menu_scan"]["label"], "Menu scans")
        self.assertEqual(data["active_users"], 2)
        # Ranked by uses; recipe images / push tokens counted nowhere.
        self.assertEqual(data["features"][0]["key"], "recipes")
        self.assertEqual(by_key["typed_meal"]["uses"], 1)
        self.assertEqual(by_key["food_scan"]["uses"], 0)
        self.assertEqual(sum(f["uses"] for f in data["features"]), 6)
        self.assertEqual(len(data["dates"]), 7)
        self.assertEqual(sum(data["series"]["recipes"]), 2)

    def test_menu_scan_is_its_own_feature_on_the_user_page(self):
        from app.api.endpoints.admin_user_activity import is_technical_event, user_event_feature

        self.assertEqual(user_event_feature("ai.request", {"request_type": "menu_scan"}), "menu_scan")
        self.assertFalse(is_technical_event("ai.request", {"request_type": "menu_scan"}))

    def test_typed_meal_estimates_are_not_food_photo_scans(self):
        from app.api.endpoints.admin_user_activity import list_user_activity, user_event_feature

        self.assertEqual(user_event_feature("ai.request", {"request_type": "meal_estimate"}), "typed_meal")
        self.assertEqual(user_event_feature("ai.request", {"request_type": "food_scan"}), "food_scan")
        typed = list_user_activity(event_type="ai.request:meal_estimate", db=self.db, current_staff=None)
        self.assertEqual(typed["total"], 1)
        # Old rows stored "Used meal_estimate AI"; the feed shows a readable label.
        self.assertEqual(typed["items"][0]["label"], "Estimated carbs for a typed meal")

    def test_event_filter_can_pick_one_ai_request_type(self):
        from app.api.endpoints.admin_user_activity import list_user_activity

        menu = list_user_activity(event_type="ai.request:menu_scan", db=self.db, current_staff=None)
        self.assertEqual(menu["total"], 1)
        self.assertEqual(menu["items"][0]["event_type"], "ai.request")
        every_ai = list_user_activity(event_type="ai.request", db=self.db, current_staff=None)
        self.assertGreater(every_ai["total"], 1)
        barcode = list_user_activity(event_type="barcode.scanned", db=self.db, current_staff=None)
        self.assertEqual(barcode["total"], 1)

    def test_unsupported_range_falls_back_to_7_days(self):
        from app.api.endpoints.admin_user_activity import feature_usage

        self.assertEqual(feature_usage(days=90, db=self.db, current_staff=None)["days"], 7)
        self.assertEqual(feature_usage(days=30, db=self.db, current_staff=None)["days"], 30)


if __name__ == "__main__":
    unittest.main()
