# Architecture

## Overview

```mermaid
flowchart LR
    subgraph Browser
        Cesium[CesiumJS 1.148]
        HTMX[HTMX 2.0]
        Vite[Vite 7]
    end

    subgraph Server
        Django[Django 5.2]
    end

    subgraph Data
        PG[(PostgreSQL 16 + PostGIS)]
    end

    Vite -->|bundles CesiumJS| Cesium
    Vite -->|bundles HTMX| HTMX
    Cesium -->|JSON: /api/stations/ /api/timeseries/ /api/districts/| Django
    HTMX -->|HTML fragment: /api/stations/{id}/panel/| Django
    Django --> PG
    OpenAQ[OpenAQ API] -->|fetch_openaq command| Django
    OSM[Geofabrik OSM extract] -->|ogr2ogr → GeoJSON| Cesium
    OSM -->|ogr2ogr → PostGIS| PG
```

## Components

| Component | Role |
|-----------|------|
| **Vite 7** | Bundles CesiumJS + HTMX + app JS. Dev proxy `/api` → Django. |
| **CesiumJS** | 3D globe: World Terrain, custom-extruded OSM buildings, AQI-colored stations/districts, time animation, camera control. |
| **HTMX** | Server-rendered UI partials — the station inspection panel. |
| **Django 5.2** | REST-ish JSON endpoints + HTML fragment views; OpenAQ ingestion command. |
| **PostgreSQL + PostGIS** | Stations (Point), measurements (time-series), districts (MultiPolygon); spatial AQI computation. |

## Data flow

1. `python manage.py fetch_openaq` → OpenAQ `/v3/locations` + `/v3/sensors/{id}/hours` → `Station` + `Measurement` rows.
2. `python manage.py import_districts` → OSM-extracted `districts.geojson` → `District` rows.
3. Frontend fetches JSON (`/api/stations/`, `/api/timeseries/`, `/api/districts/`) and renders.
4. Click a station → Cesium click handler → `htmx.ajax()` → Django renders `station_panel.html` → panel updates.

## Certification must-have → code map

| Must-have | Where |
|-----------|-------|
| Metadata styling | `airquality/aqi.py` (server) + `pm25ToAqi` (frontend); district/station colors |
| Time-dynamic animation | `airquality/views.py::timeseries` + Cesium `Clock` in `frontend/src/main.js` |
| API integration | `airquality/management/commands/fetch_openaq.py` |
| Geospatial analysis | `airquality/views.py::_district_pm25` (PostGIS `ST_Within`/`ST_Distance`) |
| Advanced camera control | `flyHome` + click-to-fly in `frontend/src/main.js` |
| Intuitive UI tied to 3D | `airquality/views.py::station_panel` + HTMX panel |

## Local dev

```bash
docker compose up --build   # db (PostGIS), web (Django), frontend (Vite)
```
