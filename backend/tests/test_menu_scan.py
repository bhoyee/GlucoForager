"""Menu scan: picks are grouped with the same verdict rules as the photo scan, personal to carbs
left today; the endpoint uses one free food scan per real menu. DB tests need TEST_DATABASE_URL."""

import os
import unittest
from unittest import mock

from app.services.menu_scan import build_menu_result

MENU = {
    "is_menu": True, "restaurant": "Taj Mahal", "language": "English", "unreadable_pages": [2, 9],
    "dishes": [
        {"name": "Chicken tikka", "description": "Grilled chicken pieces", "category": "main",
         "carbs_min_g": 6, "carbs_max_g": 12, "sugars_g": 3, "fiber_g": 2, "protein_g": 40, "fat_g": 15, "tip": "Have salad instead of rice"},
        {"name": "Chicken biryani", "description": "Spiced rice with chicken", "category": "main",
         "carbs_min_g": 80, "carbs_max_g": 100, "sugars_g": 5, "fiber_g": 3, "protein_g": 35, "fat_g": 20, "tip": "Share it"},
        {"name": "Mango lassi", "description": "Sweet mango yoghurt drink", "category": "drink",
         "carbs_min_g": 40, "carbs_max_g": 50, "sugars_g": 40, "fiber_g": 1, "protein_g": 6, "fat_g": 5, "tip": None},
        {"name": "chicken TIKKA", "category": "main", "carbs_min_g": 6, "carbs_max_g": 12},
        {"name": "Mystery", "category": "main", "carbs_min_g": None, "carbs_max_g": 10},
        "not a dish",
    ],
}


class MenuResultTests(unittest.TestCase):
    def result(self, logged=0.0, goal=130, mode="ceiling", parsed=MENU, pages=2):
        return build_menu_result(parsed, carb_goal_g=goal, goal_mode=mode, carbs_logged_today_g=logged, pages=pages)

    def test_groups_by_verdict(self):
        r = self.result()
        self.assertEqual([d["name"] for d in r["groups"]["best"]], ["Chicken tikka"])
        self.assertIn("Chicken biryani", [d["name"] for d in r["groups"]["skip"]])
        self.assertIn("Mango lassi", [d["name"] for d in r["groups"]["skip"]])
        self.assertEqual(r["dish_count"], 3)  # duplicate and carb-less dish dropped
        self.assertEqual(r["carbs_left_g"], 130)
        self.assertEqual(r["unreadable_pages"], [2])  # page 9 doesn't exist

    def test_best_pick_never_has_big_carbs(self):
        for dish in self.result()["groups"]["best"]:
            self.assertEqual(dish["verdict"], "good_fit")
            self.assertLessEqual(dish["carbs_max_g"], 43)

    def test_carbs_left_moves_a_gentle_dish_out_of_best(self):
        r = self.result(logged=127)  # 3 g left
        self.assertEqual(r["groups"]["best"], [])
        tikka = [d for d in r["groups"]["tweak"] if d["name"] == "Chicken tikka"][0]
        self.assertIn("More than your carbs left today", tikka["flags"])

    def test_type1_has_no_carbs_left(self):
        r = self.result(goal=None, mode="none")
        self.assertIsNone(r["carbs_left_g"])
        self.assertEqual([d["name"] for d in r["groups"]["best"]], ["Chicken tikka"])

    def test_not_a_menu(self):
        self.assertEqual(self.result(parsed={"is_menu": False, "dishes": []}), {"is_menu": False, "pages": 2})

    def test_english_name_kept_only_when_different(self):
        parsed = {"is_menu": True, "dishes": [
            {"name": "Pollo a la plancha", "english_name": "Grilled chicken", "category": "main", "carbs_min_g": 0, "carbs_max_g": 5},
            {"name": "Salad", "english_name": "salad", "category": "side", "carbs_min_g": 5, "carbs_max_g": 8},
        ]}
        names = {d["name"]: d["english_name"] for d in self.result(parsed=parsed)["groups"]["best"]}
        self.assertEqual(names, {"Pollo a la plancha": "Grilled chicken", "Salad": None})


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class MenuEndpointTests(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.api.endpoints import app_food_scan
        from app.database import Base, SessionLocal, engine
        from app.models.user import User

        Base.metadata.create_all(engine)
        self.ep, self.User = app_food_scan, User
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self._wipe()
        self.addCleanup(self._wipe)
        self.user = User(email="menu@test.local", hashed_password="x", blood_sugar_profile="type_2")
        self.db.add(self.user)
        self.db.commit()

    def _wipe(self):
        from sqlalchemy import text

        self.db.rollback()
        ids = [u.id for u in self.db.query(self.User).filter(self.User.email.like("menu%@test.local"))]
        if ids:
            self.db.execute(text("delete from ai_requests where user_id = any(:ids)"), {"ids": ids})
        self.db.query(self.User).filter(self.User.email.like("menu%@test.local")).delete(synchronize_session=False)
        self.db.commit()

    def call(self, parsed):
        payload = self.ep.MenuScanPayload(images_base64=["a" * 200, "b" * 200])
        with mock.patch.object(self.ep, "require_ai_feature_access", return_value={}), \
             mock.patch.object(self.ep.vision_service, "analyze_menu", return_value=parsed), \
             mock.patch.object(self.ep.cache, "incr", return_value=1), \
             mock.patch.object(self.ep.free_tier_service, "record_use_if_free") as used, \
             mock.patch.object(self.ep, "track_event"):
            return self.ep.scan_menu(payload, db=self.db, current_user=self.user, device_id=None), used

    def test_menu_uses_one_free_scan(self):
        result, used = self.call({**MENU, "model_used": "m"})
        self.assertTrue(result["is_menu"])
        self.assertEqual(result["pages"], 2)
        used.assert_called_once()

    def test_not_a_menu_is_free(self):
        result, used = self.call({"is_menu": False, "dishes": [], "model_used": "m"})
        self.assertFalse(result["is_menu"])
        used.assert_not_called()

    def test_ai_failure_is_503_and_free(self):
        from fastapi import HTTPException

        with self.assertRaises(HTTPException) as ctx:
            self.call({"is_menu": False, "raw": "vision_error", "model_used": "m"})
        self.assertEqual(ctx.exception.status_code, 503)


if __name__ == "__main__":
    unittest.main()
