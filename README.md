# UB Air Quality 3D

A CesiumJS 3D visualization of Ulaanbaatar air quality — a Cesium Certified Developer submission project.

## Stack

| Layer | Tool |
|-------|------|
| 3D globe | CesiumJS (npm, bundled by Vite) |
| Build | Vite |
| UI partials | HTMX (npm) |
| Backend | Django 5.2 |
| Database | PostgreSQL + PostGIS |

## Local development (Docker)

```bash
docker compose up --build
```

- Django backend: http://localhost:8000
- Vite frontend (CesiumJS globe): http://localhost:5173
- Postgres/PostGIS: localhost:5434 (db `ubair`, user `ubair`, password `ubair`)

### Secrets

- `backend/.env` — `OPENAQ_API_KEY=...` (OpenAQ v3 API key, https://explore.openaq.org/account)
- `frontend/.env` — `VITE_CESIUM_ION_TOKEN=...` (Cesium ion token, https://ion.cesium.com/tokens)

Both are gitignored; see the matching `.env.example` files.

## Data pipeline

### Air quality (OpenAQ)

```bash
docker compose exec web python manage.py fetch_openaq            # winter 2019 default
docker compose exec web python manage.py fetch_openaq --start 2025-11-01 --end 2025-12-01
```

Pulls UB monitoring stations + hourly PM2.5 into PostGIS. `GET /api/stations/` serves stations with latest value + computed AQI.

### 3D buildings (OSM, custom-extruded)

Cesium's OSM Buildings tileset has no UB coverage, so buildings are extruded from OSM footprints:

```bash
# 1. download Mongolia extract (~62 MB)
curl -sL -o backend/data/mongolia.osm.pbf "https://download.geofabrik.de/asia/mongolia/mongolia-latest.osm.pbf"

# 2. extract UB building footprints + heights (GDAL in the web image)
docker compose exec web ogr2ogr -f GeoJSON /app/data/ub-buildings.geojson /app/data/mongolia.osm.pbf \
  -oo CONFIG_FILE=/app/data/osmconf.ini \
  -sql 'SELECT building, building_levels, height FROM multipolygons WHERE building IS NOT NULL' \
  -spat 106.88 47.88 106.96 47.94 -lco RFC7946=YES

# 3. serve to the frontend
cp backend/data/ub-buildings.geojson frontend/public/buildings.geojson
```

`frontend/public/buildings.geojson` and `backend/data/` are gitignored (generated).

### Districts (duureg)

```bash
docker compose exec web python manage.py import_districts
```

Imports UB's core duureg boundaries (from the same OSM extract) into PostGIS. `GET /api/districts/` colors each district by AQI (mean PM2.5 of stations inside, else nearest station).

## Submission (Cesium Certified Developer)

- [Narrative](docs/NARRATIVE.md) — goal, steps, result, next steps
- [Architecture](docs/ARCHITECTURE.md) — diagram + technical docs

## Deployment

See [docs/DEPLOY.md](docs/DEPLOY.md) — production runs on a VPS via Docker Compose (Caddy + gunicorn + PostGIS).

## Requirements

Tracked as GitHub issues — see the epic (#1) and linked issues for the certification mapping.
