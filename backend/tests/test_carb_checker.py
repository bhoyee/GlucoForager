"""Free website carb checker: limits, cache use, daily cap and counts. Needs TEST_DATABASE_URL."""

import json
import os
import unittest
from unittest import mock

FOOD = {"recognized": True, "food_name": "Burrito", "carbs_g": 70, "carbs_range": [60, 85],
        "items": [{"name": "Tortilla", "carbs_g": 35}, {"name": "Rice", "carbs_g": 35}],
        "assumed": "Large tortilla.", "confidence": "medium"}


class CleanMealTest(unittest.TestCase):
    def test_rejects_links_empty_and_too_long(self):
        from app.services import carb_checker_service as ccs

        self.assertEqual(ccs.clean_meal("  chicken   burrito "), "chicken burrito")
        for bad in ["", "1", "12345", "see https://spam.example", "x" * 151, "<script>"]:
            with self.assertRaises(ccs.CheckRefused):
                ccs.clean_meal(bad)


@unittest.skipUnless(os.getenv("TEST_DATABASE_URL"), "needs TEST_DATABASE_URL (Postgres)")
class CarbCheckerTest(unittest.TestCase):
    def setUp(self):
        import app.models  # noqa: F401
        from app.database import Base, SessionLocal, engine
        from app.models.app_setting import AppSetting
        from app.models.carb_checker_day import CarbCheckerDay
        from app.services import carb_checker_service as ccs
        from app.services import meal_carb_estimate as mce

        Base.metadata.create_all(engine)
        self.ccs, self.mce, self.Day, self.Setting = ccs, mce, CarbCheckerDay, AppSetting
        self.db = SessionLocal()
        self.addCleanup(self.db.close)
        self._wipe()
        self.addCleanup(self._wipe)
        mce.cache.client = None
        mce.cache.memory_cache.clear()
        self.ai_calls = []

        def fake_estimate(text):
            self.ai_calls.append(text)
            result = FOOD if "burrito" in text or "rice" in text else {"recognized": False}
            mce.cache.set(mce._cache_key(mce.normalize(text)), json.dumps(result))
            return result, False

        p = mock.patch.object(mce, "estimate_meal_carbs", fake_estimate)
        p.start()
        self.addCleanup(p.stop)

    def _wipe(self):
        self.db.query(self.Day).delete()
        self.db.query(self.Setting).filter(self.Setting.key.like("carb_checker_%")).delete(synchronize_session=False)
        self.db.commit()

    def check(self, meal, ip="1.1.1.1", **kw):
        self.mce.cache.memory_cache.pop(f"carb_checker:gap:{self.ccs._visitor(ip)}", None)  # skip the 10 s wait
        return self.ccs.check_meal(self.db, ip=ip, meal=meal, **kw)

    def refused(self, meal, ip="1.1.1.1", **kw):
        with self.assertRaises(self.ccs.CheckRefused) as ctx:
            self.check(meal, ip, **kw)
        return ctx.exception.code

    def day(self):
        return self.db.query(self.Day).one()

    def test_check_returns_estimate_and_counts(self):
        out = self.check("Chicken burrito")
        self.assertEqual(out["result"]["carbs_g"], 70)
        self.assertEqual(out["remaining_today"], 2)
        self.db.expire_all()
        self.assertEqual((self.day().checks, self.day().ai_calls), (1, 1))

    def test_repeat_meal_comes_from_cache_and_is_free(self):
        self.check("chicken burrito", ip="1.1.1.1")
        self.check("Chicken  BURRITO", ip="2.2.2.2")
        self.assertEqual(len(self.ai_calls), 1)
        self.db.expire_all()
        self.assertEqual((self.day().checks, self.day().ai_calls), (2, 1))

    def test_three_a_day_per_visitor(self):
        for meal in ["rice a", "rice b", "rice c"]:
            self.check(meal)
        self.assertEqual(self.refused("rice d"), "daily_limit")
        self.check("rice d", ip="9.9.9.9")  # someone else is fine

    def test_ten_seconds_between_checks(self):
        self.check("rice a")
        with self.assertRaises(self.ccs.CheckRefused) as ctx:
            self.ccs.check_meal(self.db, ip="1.1.1.1", meal="rice b")
        self.assertEqual(ctx.exception.code, "too_fast")

    def test_daily_cap_on_new_ai_checks_but_cached_still_work(self):
        self.ccs.update_settings(self.db, daily_cap=1)
        self.check("rice a", ip="1.0.0.1")
        self.assertEqual(self.refused("rice b", ip="1.0.0.2"), "busy")
        self.assertEqual(self.check("rice a", ip="1.0.0.3")["result"]["carbs_g"], 70)
        self.db.expire_all()
        self.assertEqual((self.day().ai_calls, self.day().limited), (1, 1))

    def test_switched_off(self):
        self.ccs.update_settings(self.db, enabled=False)
        self.assertEqual(self.refused("rice a"), "disabled")
        self.assertEqual(self.ai_calls, [])

    def test_bot_trap_and_not_food(self):
        self.assertEqual(self.refused("rice a", trap="http://x"), "invalid")
        self.assertEqual(self.refused("my car keys"), "not_food")

    def test_examples_only_show_cached_answers(self):
        self.assertEqual(self.ccs.examples(), [])
        self.check("Chicken burrito with rice and beans")
        self.assertEqual([e["meal"] for e in self.ccs.examples()], ["Chicken burrito with rice and beans"])

    def test_app_clicks_and_stats(self):
        self.check("rice a")
        self.ccs.record_app_click(self.db)
        s = self.ccs.stats(self.db)
        self.assertEqual(s["today"]["app_clicks"], 1)
        self.assertEqual(s["totals"]["checks"], 1)
        self.assertEqual(s["cost_usd"], 0.0)


if __name__ == "__main__":
    unittest.main()
