import unittest

from app.services.diabetes_food_note import build_diabetes_note, reconcile_with_impact
from app.services.glucose_impact import estimate_impact


def photo_verdict(carbs, sugars, fiber, protein, fat, pct_of_meal):
    impact = estimate_impact(carbs_g=carbs, fiber_g=fiber, protein_g=protein, fat_g=fat, sugars_g=sugars)
    note = reconcile_with_impact(build_diabetes_note(carbs_g=carbs, sugars_g=sugars, fiber_g=fiber), impact,
                                 pct_of_meal=pct_of_meal)
    return impact["impact"], note


class VerdictConsistencyTests(unittest.TestCase):
    def test_big_pasta_plate_is_not_a_good_choice(self):
        # The real production case: 60g carbs, 8g sugar, 5g fibre, 140% of a meal.
        impact, note = photo_verdict(60, 8, 5, 25, 15, 140)
        self.assertEqual(impact, "sharp")
        self.assertEqual(note["verdict"], "use_caution")
        self.assertIn("Likely a sharp rise", note["flags"])
        self.assertIn("More carbs than a typical meal for your goal", note["flags"])

    def test_gentle_low_carb_plate_stays_good(self):
        impact, note = photo_verdict(12, 6, 4, 38, 18, 28)
        self.assertEqual(impact, "gentle")
        self.assertEqual(note["verdict"], "good_fit")
        self.assertEqual(note["flags"], [])

    def test_moderate_rise_is_at_least_moderate(self):
        note = reconcile_with_impact({"verdict": "good_fit", "flags": []}, {"impact": "moderate"})
        self.assertEqual(note["verdict"], "moderate")

    def test_large_meal_share_alone_raises_to_caution(self):
        note = reconcile_with_impact({"verdict": "good_fit", "flags": []}, {"impact": "gentle"}, pct_of_meal=120)
        self.assertEqual(note["verdict"], "use_caution")

    def test_no_meal_share_type1_uses_impact_only(self):
        note = reconcile_with_impact({"verdict": "good_fit", "flags": []}, {"impact": "gentle"}, pct_of_meal=None)
        self.assertEqual(note["verdict"], "good_fit")

    def test_per_100g_sharp_only_reaches_moderate(self):
        note = reconcile_with_impact({"verdict": "good_fit", "flags": []}, {"impact": "sharp"}, per_serving=False)
        self.assertEqual(note["verdict"], "moderate")
        self.assertIn("Sharp rise per 100g - mind the portion", note["flags"])

    def test_never_lowers_an_existing_caution(self):
        note = reconcile_with_impact({"verdict": "use_caution", "flags": ["High in sugar", "Highly processed"]},
                                     {"impact": "gentle"})
        self.assertEqual(note["verdict"], "use_caution")

    def test_unknown_and_missing_are_left_alone(self):
        self.assertEqual(reconcile_with_impact({"verdict": "unknown", "flags": []}, {"impact": "sharp"})["verdict"], "unknown")
        self.assertIsNone(reconcile_with_impact(None, {"impact": "sharp"}))
        self.assertEqual(reconcile_with_impact({"verdict": "good_fit", "flags": []}, None)["verdict"], "good_fit")


if __name__ == "__main__":
    unittest.main()
