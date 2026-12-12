import json

from django.conf import settings
from django.contrib.gis.geos import GEOSGeometry
from django.core.management.base import BaseCommand

from airquality.models import District

# Ulaanbaatar's 9 duureg (districts), Cyrillic prefix -> English display name.
UB_DISTRICTS = {
    "Багануур": "Baganuur",
    "Багахангай": "Bagakhangai",
    "Баянгол": "Bayangol",
    "Баянзүрх": "Bayanzürkh",
    "Налайх": "Nalaikh",
    "Сонгинохайрхан": "Songinokhairkhan",
    "Сүхбаатар": "Sükhbaatar",
    "Хан-Уул": "Khan-Uul",
    "Чингэлтэй": "Chingeltei",
}


class Command(BaseCommand):
    help = "Import UB district (duureg) boundaries from OSM GeoJSON"

    def handle(self, *args, **options):
        path = settings.BASE_DIR / "data" / "districts.geojson"
        data = json.loads(path.read_text())

        count = 0
        for feature in data["features"]:
            raw_name = feature["properties"].get("name", "")
            cyrillic = raw_name.split()[0]
            if cyrillic not in UB_DISTRICTS:
                continue
            geom = GEOSGeometry(json.dumps(feature["geometry"]), srid=4326)
            District.objects.update_or_create(
                name=UB_DISTRICTS[cyrillic],
                defaults={"boundary": geom},
            )
            count += 1

        self.stdout.write(self.style.SUCCESS(f"Imported {count} districts"))
