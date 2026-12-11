from django.contrib.gis.db import models


class Station(models.Model):
    openaq_id = models.IntegerField(unique=True)
    name = models.CharField(max_length=255)
    location = models.PointField(srid=4326)
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return self.name


class Measurement(models.Model):
    station = models.ForeignKey(
        Station, on_delete=models.CASCADE, related_name="measurements"
    )
    datetime = models.DateTimeField()
    value = models.FloatField()

    class Meta:
        ordering = ["datetime"]
        constraints = [
            models.UniqueConstraint(
                fields=["station", "datetime"], name="uniq_station_datetime"
            ),
        ]

    def __str__(self):
        return f"{self.station.name} @ {self.datetime}: {self.value}"


class District(models.Model):
    name = models.CharField(max_length=255, unique=True)
    boundary = models.MultiPolygonField(srid=4326)

    def __str__(self):
        return self.name
