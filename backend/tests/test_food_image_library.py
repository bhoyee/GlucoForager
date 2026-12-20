import unittest

from app.services.food_image_library import _is_drink, food_key


class DrinkDetectionTests(unittest.TestCase):
    def test_squash_drink_is_a_drink(self):
        self.assertTrue(_is_drink(food_key("orange squash")))

    def test_squash_vegetables_and_soup_are_food(self):
        for name in ("butternut squash", "spaghetti squash", "squash soup", "acorn squash"):
            self.assertFalse(_is_drink(food_key(name)), name)


if __name__ == "__main__":
    unittest.main()
