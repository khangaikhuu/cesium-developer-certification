from django.urls import path

from . import views

urlpatterns = [
    path("stations/", views.stations, name="stations"),
    path("stations/<int:openaq_id>/panel/", views.station_panel, name="station_panel"),
    path("timeseries/", views.timeseries, name="timeseries"),
    path("districts/", views.districts, name="districts"),
]
