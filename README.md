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

### Cesium ion token (optional for now)

Copy `frontend/.env.example` → `frontend/.env` and set `VITE_CESIUM_ION_TOKEN`.
Needed for World Terrain + OSM Buildings (issue #2); the base scene works without it.

## Requirements

Tracked as GitHub issues — see the epic (#1) and linked issues for the certification mapping.
