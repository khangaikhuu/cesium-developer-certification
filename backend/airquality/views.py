from django.http import JsonResponse

from .aqi import pm25_to_aqi
from .models import Station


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
