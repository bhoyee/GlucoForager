import unittest

from app.services.ai_vision import AIVisionService


class ParseIngredientsTests(unittest.TestCase):
    def setUp(self):
        self.svc = AIVisionService.__new__(AIVisionService)

    def test_keeps_letters_n_s_and_d(self):
        self.assertEqual(
            self.svc._parse_ingredients("spinach, grilled chicken, seasoned rice, diet soda"),
            ["spinach", "grilled chicken", "seasoned rice", "diet soda"],
        )

    def test_splits_bulleted_and_numbered_lines(self):
        self.assertEqual(
            self.svc._parse_ingredients("1. Romaine lettuce\n- Parmesan cheese\n\u2022 onions; dates"),
            ["Romaine lettuce", "Parmesan cheese", "onions", "dates"],
        )

    def test_empty(self):
        self.assertEqual(self.svc._parse_ingredients(""), [])


if __name__ == "__main__":
    unittest.main()
