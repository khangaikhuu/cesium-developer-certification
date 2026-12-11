from django.contrib.gis.geos import MultiPolygon, Point, Polygon
from django.test import SimpleTestCase, TestCase

from .aqi import pm25_to_aqi
from .models import District, Measurement, Station
from .views import _district_pm25


class AqiTests(SimpleTestCase):
    def test_good(self):
        self.assertEqual(pm25_to_aqi(10)["category"], "Good")

    def test_unhealthy(self):
        self.assertEqual(pm25_to_aqi(134)["category"], "Unhealthy")

    def test_hazardous(self):
        self.assertEqual(pm25_to_aqi(300)["category"], "Hazardous")

    def test_none(self):
        self.assertIsNone(pm25_to_aqi(None))


class DistrictPm25Tests(TestCase):
    def setUp(self):
        poly = Polygon.from_bbox((106.90, 47.90, 106.92, 47.92))
        self.district = District.objects.create(
            name="Test", boundary=MultiPolygon(poly)
        )
        inside = Station.objects.create(
            openaq_id=1, name="In", location=Point(106.91, 47.91, srid=4326)
        )
        Measurement.objects.create(
            station=inside, datetime="2019-01-01T00:00:00Z", value=100
        )
        outside = Station.objects.create(
            openaq_id=2, name="Out", location=Point(106.99, 47.99, srid=4326)
        )
        Measurement.objects.create(
            station=outside, datetime="2019-01-01T00:00:00Z", value=200
        )

    def test_uses_station_inside(self):
        self.assertEqual(_district_pm25(self.district), 100)

    def test_falls_back_to_nearest(self):
        empty = District.objects.create(
            name="Empty",
            boundary=MultiPolygon(Polygon.from_bbox((106.98, 47.98, 106.99, 47.99))),
        )
        self.assertEqual(_district_pm25(empty), 200)
