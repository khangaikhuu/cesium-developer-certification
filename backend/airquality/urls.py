from django.urls import path

from . import views

urlpatterns = [
    path("stations/", views.stations, name="stations"),
    path("timeseries/", views.timeseries, name="timeseries"),
    path("districts/", views.districts, name="districts"),
]
