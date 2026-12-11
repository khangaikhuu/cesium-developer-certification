# Project Narrative — UB Air Quality 3D

## Goal

Ulaanbaatar is one of the most polluted capitals on Earth in winter. The city's
ger districts burn raw coal for heat, driving PM2.5 to 5–10× WHO limits
overnight. This project visualizes that crisis in 3D — *where* and *when*
pollution peaks across the city — using real monitoring data and CesiumJS.

## Why this project

The Cesium Certified Developer program requires a unique, working project (not a
tutorial clone). UB's air-quality story is real, local, and data-rich, and it
maps naturally onto the required CesiumJS features: metadata styling, time
dynamics, geospatial analysis, and 3D navigation.

## Steps taken

1. **Data discovery** — probed the OpenAQ API for Ulaanbaatar coverage. Found the
   national monitoring network (hourly PM2.5, 2016–2019) plus a handful of
   currently-active sensors (2025–26).
2. **Backend + ingestion** — built a Django 5.2 app on PostgreSQL/PostGIS. A
   `fetch_openaq` management command pulls stations + hourly PM2.5 (8,396
   measurements for winter 2019), handling pagination, rate limits, null values,
   and network errors.
3. **Geospatial analysis** — imported UB's duureg (district) boundaries from
   OpenStreetMap; computed per-district AQI server-side with PostGIS
   (`ST_Within` for stations inside a district, nearest-station fallback via
   `ST_Distance`).
4. **3D city** — Cesium's OSM Buildings tileset has no UB coverage, so I extruded
   ~4,600 building footprints from OSM myself: Geofabrik extract → GDAL
   (`ogr2ogr`) → GeoJSON → terrain-clamped `PolygonGeometry` primitives in
   CesiumJS.
5. **Visualization** — stations and districts color-coded by EPA AQI; a
   time-dynamic animation over winter (Cesium `Clock`); a click-to-inspect panel
   served by HTMX; a home/camera button.

## Final result

A working single-page app: 3D terrain + custom-extruded buildings, 9–15
monitoring stations and 6 districts color-coded by AQI, a winter time-slider,
and a server-rendered station inspection panel with a 48-hour sparkline.

## Next steps

- Ingest the 2025–26 active sensors (add a second fetch window).
- Animate district colors over time (currently a static snapshot).
- Add an AQI legend/scale to the UI.
- Deploy to a VPS (issue #10).
