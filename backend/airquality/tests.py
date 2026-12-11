from django.test import SimpleTestCase

from .aqi import pm25_to_aqi


class AqiTests(SimpleTestCase):
    def test_good(self):
        self.assertEqual(pm25_to_aqi(10)["category"], "Good")

    def test_unhealthy(self):
        self.assertEqual(pm25_to_aqi(134)["category"], "Unhealthy")

    def test_hazardous(self):
        self.assertEqual(pm25_to_aqi(300)["category"], "Hazardous")

    def test_none(self):
        self.assertIsNone(pm25_to_aqi(None))
