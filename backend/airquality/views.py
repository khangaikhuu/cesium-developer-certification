import json

from django.contrib.gis.db.models.functions import Distance
from django.http import JsonResponse

from .aqi import pm25_to_aqi
from .models import District, Station


def _district_pm25(district):
    """Latest PM2.5 for a district: mean of stations inside, else nearest station."""
    stations = Station.objects.filter(location__within=district.boundary)
    values = []
    for station in stations:
        latest = station.measurements.order_by("-datetime").first()
        if latest:
            values.append(latest.value)
    if values:
        return sum(values) / len(values)

    nearest = (
        Station.objects.annotate(dist=Distance("location", district.boundary.centroid))
        .order_by("dist")
        .first()
    )
    if nearest:
        latest = nearest.measurements.order_by("-datetime").first()
        if latest:
            return latest.value
    return None


def stations(request):
    out = []
    for station in Station.objects.all():
        latest = station.measurements.order_by("-datetime").first()
        item = {
            "id": station.openaq_id,
            "name": station.name,
            "lon": station.location.x,
            "lat": station.location.y,
            "latest_value": latest.value if latest else None,
            "latest_datetime": latest.datetime.isoformat() if latest else None,
        }
        if latest:
            item["aqi"] = pm25_to_aqi(latest.value)
        out.append(item)
    return JsonResponse({"stations": out})


def timeseries(request):
    stations = []
    for station in Station.objects.all():
        series = [
            [int(m.datetime.timestamp() * 1000), m.value]
            for m in station.measurements.order_by("datetime")
        ]
        if series:
            stations.append(
                {
                    "id": station.openaq_id,
                    "name": station.name,
                    "lon": station.location.x,
                    "lat": station.location.y,
                    "series": series,
                }
            )
    return JsonResponse({"stations": stations})


def districts(request):
    features = []
    for district in District.objects.all():
        pm25 = _district_pm25(district)
        aqi = pm25_to_aqi(pm25) if pm25 is not None else None
        centroid = district.boundary.centroid
        features.append(
            {
                "type": "Feature",
                "geometry": json.loads(district.boundary.geojson),
                "properties": {
                    "name": district.name,
                    "pm25": pm25,
                    "aqi": aqi["aqi"] if aqi else None,
                    "category": aqi["category"] if aqi else "No data",
                    "color": aqi["color"] if aqi else "#888888",
                    "centroid": [centroid.x, centroid.y],
                },
            }
        )
    return JsonResponse({"type": "FeatureCollection", "features": features})
