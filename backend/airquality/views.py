import json

from django.contrib.gis.db.models.functions import Distance
from django.http import JsonResponse
from django.shortcuts import get_object_or_404, render

from .aqi import pm25_to_aqi
from .models import District, Station


def _district_stations(district):
    """Stations representing a district: those inside, else the nearest one."""
    inside = list(Station.objects.filter(location__within=district.boundary))
    if inside:
        return inside
    nearest = (
        Station.objects.annotate(dist=Distance("location", district.boundary.centroid))
        .order_by("dist")
        .first()
    )
    return [nearest] if nearest else []


def _district_pm25(district):
    """Latest PM2.5 for a district: mean of its stations."""
    values = []
    for station in _district_stations(district):
        latest = station.measurements.order_by("-datetime").first()
        if latest:
            values.append(latest.value)
    return sum(values) / len(values) if values else None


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
                    "station_ids": [s.openaq_id for s in _district_stations(district)],
                },
            }
        )
    return JsonResponse({"type": "FeatureCollection", "features": features})


def _sparkline(values, color):
    if len(values) < 2:
        return ""
    width, height = 280, 70
    low, high = min(values), max(values)
    rng = (high - low) or 1.0
    n = len(values)
    pts = []
    for i, v in enumerate(values):
        x = i / (n - 1) * width
        y = height - (v - low) / rng * (height - 6) - 3
        pts.append(f"{x:.1f},{y:.1f}")
    return (
        f'<svg class="spark" viewBox="0 0 {width} {height}" '
        f'preserveAspectRatio="none" width="100%" height="70">'
        f'<polyline points="{" ".join(pts)}" fill="none" '
        f'stroke="{color}" stroke-width="2"/></svg>'
    )


def station_panel(request, openaq_id):
    station = get_object_or_404(Station, openaq_id=openaq_id)
    latest = station.measurements.order_by("-datetime").first()
    aqi = pm25_to_aqi(latest.value) if latest else None
    recent = list(station.measurements.order_by("-datetime")[:48])
    recent.reverse()
    spark = _sparkline(
        [m.value for m in recent], aqi["color"] if aqi else "#888888"
    )
    return render(
        request,
        "airquality/station_panel.html",
        {"station": station, "latest": latest, "aqi": aqi, "spark": spark},
    )
