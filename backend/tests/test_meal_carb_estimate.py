import unittest
from unittest import mock

from app.services import meal_carb_estimate as mce


class CleanTest(unittest.TestCase):
    def test_not_food(self):
        self.assertEqual(mce._clean({"recognized": False}), {"recognized": False})

    def test_clamps_and_tidies(self):
        out = mce._clean({
            "recognized": True,
            "food_name": "  Jollof   rice ",
            "carbs_g": 999.6,
            "items": [{"name": "Jollof rice", "carbs_g": 45.4}, {"bad": 1}],
            "confidence": "weird",
        })
        self.assertEqual(out["carbs_g"], 45)  # the breakdown wins over a wild total
        self.assertEqual(out["food_name"], "Jollof rice")
        self.assertEqual(out["items"], [{"name": "Jollof rice", "carbs_g": 45}])
        self.assertEqual(out["confidence"], "medium")

    def test_total_is_capped(self):
        self.assertEqual(mce._clean({"recognized": True, "carbs_g": 999.6})["carbs_g"], mce.MAX_CARBS_G)

    def test_total_is_the_sum_of_the_items(self):
        out = mce._clean({
            "recognized": True,
            "food_name": "Fried chicken",
            "carbs_g": 3,
            "items": [{"name": "Fried chicken breast", "carbs_g": 14}, {"name": "Cheese", "carbs_g": 2}, {"name": "Cold coffee", "carbs_g": 0}],
        })
        self.assertEqual(out["carbs_g"], 16)

    def test_range_must_contain_the_total(self):
        ok = mce._clean({"recognized": True, "carbs_g": 14, "carbs_low": 10, "carbs_high": 21})
        self.assertEqual(ok["carbs_range"], [10, 21])
        bad = mce._clean({"recognized": True, "carbs_g": 14, "carbs_low": 20, "carbs_high": 30})
        self.assertIsNone(bad["carbs_range"])
        self.assertIsNone(mce._clean({"recognized": True, "carbs_g": 14})["carbs_range"])

    def test_assumption_is_kept_short(self):
        out = mce._clean({"recognized": True, "carbs_g": 10, "assumed": "  Assumed   breaded chicken. " + "x" * 300})
        self.assertTrue(out["assumed"].startswith("Assumed breaded chicken."))
        self.assertLessEqual(len(out["assumed"]), 160)
        self.assertIsNone(mce._clean({"recognized": True, "carbs_g": 10})["assumed"])

    def test_unparseable_carbs_is_a_failure(self):
        self.assertIsNone(mce._clean({"recognized": True, "carbs_g": "lots"}))

    def test_no_api_key_means_no_estimate(self):
        with mock.patch.object(mce.settings, "openai_api_key", None), mock.patch.object(mce.cache, "get", return_value=None):
            self.assertEqual(mce.estimate_meal_carbs("rice"), (None, False))

    def test_cached_answer_is_reused(self):
        with mock.patch.object(mce.cache, "get", return_value='{"recognized": true, "carbs_g": 45}'):
            self.assertEqual(mce.estimate_meal_carbs("  Jollof RICE "), ({"recognized": True, "carbs_g": 45}, True))


if __name__ == "__main__":
    unittest.main()
