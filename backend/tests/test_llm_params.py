import unittest

from app.core.constants import TIER_CONFIG
from app.services.llm_params import MAIN_MODEL, completion_params, is_reasoning_model


class CompletionParamsTests(unittest.TestCase):
    def test_thinking_models_get_reasoning_settings(self):
        for model in ("gpt-6.2-sol", "gpt-5.2-2025-12-11", "o3-mini"):
            self.assertTrue(is_reasoning_model(model))
            params = completion_params(model, temperature=0.3, max_tokens=500)
            self.assertNotIn("temperature", params)
            self.assertNotIn("max_tokens", params)
            self.assertEqual(params["reasoning_effort"], "low")
            self.assertGreater(params["max_completion_tokens"], 500)

    def test_older_models_keep_temperature_and_max_tokens(self):
        for model in ("gpt-4o-mini", "gpt-4o-2024-11-20", "deepseek-chat"):
            self.assertEqual(
                completion_params(model, temperature=0.3, max_tokens=500),
                {"temperature": 0.3, "max_tokens": 500},
            )
        self.assertEqual(completion_params("gpt-4o", temperature=0.2), {"temperature": 0.2})

    def test_free_and_paid_start_with_the_main_model(self):
        for tier in ("free", "premium"):
            cfg = TIER_CONFIG[tier]
            self.assertEqual(cfg["vision_model"], MAIN_MODEL)
            self.assertEqual(cfg["recipe_models"][0], MAIN_MODEL)
            self.assertEqual(cfg["recipe_models_fast"][0], MAIN_MODEL)
            self.assertNotIn("gpt-5-2025-08-07", cfg["recipe_models"])


if __name__ == "__main__":
    unittest.main()
