import json
import urllib.error
import urllib.request
from datetime import datetime

from django.conf import settings
from django.contrib.gis.geos import Point
from django.core.management.base import BaseCommand, CommandError

from airquality.models import Measurement, Station

API_BASE = "https://api.openaq.org/v3"
PM25 = 2  # OpenAQ parameter id for PM2.5


def api_get(path, params):
    query = "&".join(f"{k}={v}" for k, v in params.items())
    url = f"{API_BASE}{path}?{query}"
    req = urllib.request.Request(url, headers={"X-API-Key": settings.OPENAQ_API_KEY})
    try:
        with urllib.request.urlopen(req, timeout=30) as resp:
            return json.load(resp)
    except urllib.error.HTTPError as exc:
        raise CommandError(f"OpenAQ HTTP {exc.code}: {exc.read().decode()[:200]}")
    except urllib.error.URLError as exc:
        raise CommandError(f"OpenAQ network error: {exc.reason}")


class Command(BaseCommand):
    help = "Fetch UB PM2.5 stations + hourly measurements from OpenAQ"

    def add_arguments(self, parser):
        parser.add_argument("--lat", type=float, default=47.9181)
        parser.add_argument("--lon", type=float, default=106.9176)
        parser.add_argument("--radius", type=int, default=25000)
        parser.add_argument("--start", default="2019-01-01")
        parser.add_argument("--end", default="2019-03-31")

    def handle(self, *args, **options):
        if not settings.OPENAQ_API_KEY:
            raise CommandError("OPENAQ_API_KEY is not set (backend/.env)")

        start = f"{options['start']}T00:00:00Z"
        end = f"{options['end']}T23:59:59Z"

        data = api_get(
            "/locations",
            {
                "coordinates": f"{options['lat']},{options['lon']}",
                "radius": options["radius"],
                "limit": 100,
            },
        )
        locations = data.get("results", [])
        self.stdout.write(f"Found {len(locations)} locations near UB")

        station_count = 0
        measurement_count = 0
        for loc in locations:
            coords = loc.get("coordinates")
            if not coords:
                continue
            sensors = api_get(
                f"/locations/{loc['id']}/sensors", {"limit": 100}
            ).get("results", [])
            sensor = next(
                (s for s in sensors if s.get("parameter", {}).get("id") == PM25), None
            )
            if sensor is None:
                continue

            station, _ = Station.objects.update_or_create(
                openaq_id=loc["id"],
                defaults={
                    "name": loc["name"],
                    "location": Point(
                        coords["longitude"], coords["latitude"], srid=4326
                    ),
                },
            )
            station_count += 1

            page = 1
            total = 0
            while True:
                d = api_get(
                    f"/sensors/{sensor['id']}/hours",
                    {
                        "datetime_from": start,
                        "datetime_to": end,
                        "limit": 1000,
                        "page": page,
                    },
                )
                results = d.get("results", [])
                for row in results:
                    value = row.get("value")
                    if value is None:
                        continue
                    ts = row["period"]["datetimeFrom"]["utc"].replace("Z", "+00:00")
                    dt = datetime.fromisoformat(ts)
                    _, created = Measurement.objects.update_or_create(
                        station=station, datetime=dt, defaults={"value": row["value"]}
                    )
                    if created:
                        measurement_count += 1
                    total += 1
                if len(results) < 1000:
                    break
                page += 1

            self.stdout.write(f"  {station.name}: {total} hourly values")

        self.stdout.write(
            self.style.SUCCESS(
                f"Done: {station_count} stations, {measurement_count} new measurements"
            )
        )
