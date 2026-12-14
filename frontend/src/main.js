import 'htmx.org';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import './style.css';

const ionToken = import.meta.env.VITE_CESIUM_ION_TOKEN;
if (ionToken) {
  Cesium.Ion.defaultAccessToken = ionToken;
}

const viewer = new Cesium.Viewer('cesiumContainer', {
  baseLayerPicker: false,
  geocoder: false,
});

const errorBanner = document.getElementById('errorBanner');

function showError(message) {
  errorBanner.textContent = message;
  errorBanner.hidden = false;
  console.error(message);
}

async function setupImagery() {
  try {
    const imagery = await Cesium.createWorldImageryAsync();
    viewer.imageryLayers.removeAll();
    viewer.imageryLayers.addImageryProvider(imagery);
  } catch (err) {
    showError('Could not load satellite imagery. Check your Cesium ion token.');
  }
}
setupImagery();

const HOME = { lon: 106.9176, lat: 47.9181, height: 25000 };

function flyHome() {
  viewer.camera.flyTo({
    destination: Cesium.Cartesian3.fromDegrees(HOME.lon, HOME.lat, HOME.height),
    duration: 1.5,
  });
}

document.getElementById('homeBtn').addEventListener('click', flyHome);

viewer.camera.setView({
  destination: Cesium.Cartesian3.fromDegrees(HOME.lon, HOME.lat, HOME.height),
});

async function init3D() {
  // setTerrain() is async internally: the provider isn't usable until ready.
  const terrain = Cesium.Terrain.fromWorldTerrain();
  viewer.scene.setTerrain(terrain);
  if (!terrain.ready) {
    await new Promise((resolve, reject) => {
      terrain.readyEvent.addEventListener(() => resolve());
      terrain.errorEvent.addEventListener((err) => reject(err));
    });
  }
  await loadBuildings(terrain.provider);
}
init3D().catch((err) => {
  console.error('3D setup failed:', err);
  showError('Could not load 3D terrain or building data.');
});

const stationEntities = {};
const seriesByStationId = new Map();
const districtInfo = [];
// Semi-transparent pastel so imagery and buildings stay visible underneath.
function pastel(cssColor) {
  return Cesium.Color.lerp(
    Cesium.Color.fromCssColorString(cssColor),
    Cesium.Color.WHITE,
    0.45,
    new Cesium.Color()
  ).withAlpha(0.45);
}

async function loadStations() {
  const res = await fetch('/api/stations/');
  if (!res.ok) throw new Error(`stations fetch failed: ${res.status}`);
  const data = await res.json();
  for (const s of data.stations) {
    const aqi = s.aqi;
    const entity = viewer.entities.add({
      id: `station-${s.id}`,
      position: Cesium.Cartesian3.fromDegrees(s.lon, s.lat),
      point: {
        pixelSize: 10,
        color: Cesium.Color.fromCssColorString(aqi ? aqi.color : '#888888'),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 1,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
      },
      label: {
        text: aqi ? `${aqi.aqi}\n${s.name}` : s.name,
        font: '600 13px sans-serif',
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString('#111111').withAlpha(0.75),
        backgroundPadding: new Cesium.Cartesian2(6, 4),
        pixelOffset: new Cesium.Cartesian2(0, -22),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
      },
      name: s.name,
    });
    stationEntities[s.id] = entity;
  }
}

// EPA AQI for PM2.5 — mirrors backend airquality/aqi.py.
function pm25ToAqi(value) {
  const breakpoints = [
    [0, 12, 0, 50, '#00e400'],
    [12.1, 35.4, 51, 100, '#ffff00'],
    [35.5, 55.4, 101, 150, '#ff7e00'],
    [55.5, 150.4, 151, 200, '#ff0000'],
    [150.5, 250.4, 201, 300, '#8f3f97'],
    [250.5, 500.4, 301, 500, '#7e0023'],
  ];
  if (value == null) return null;
  for (const [cLow, cHigh, iLow, iHigh, color] of breakpoints) {
    if (value >= cLow && value <= cHigh) {
      const aqi = Math.round(((iHigh - iLow) / (cHigh - cLow)) * (value - cLow) + iLow);
      return { aqi, color };
    }
  }
  return { aqi: 500, color: '#7e0023' };
}

// Nearest sample (by time) in a sorted [ms, value] series.
function valueAt(series, timeMs) {
  let lo = 0;
  let hi = series.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (series[mid][0] < timeMs) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && lo < series.length) {
    const before = series[lo - 1];
    const after = series[lo];
    return timeMs - before[0] <= after[0] - timeMs ? before[1] : after[1];
  }
  return series[lo][1];
}

const stationSeries = [];
let lastHourMs = null;
let districtPrimitive = null;
const timeLabel = document.getElementById('timeLabel');

function updateTime() {
  const nowMs = Cesium.JulianDate.toDate(viewer.clock.currentTime).getTime();
  const hourMs = Math.floor(nowMs / 3600000);
  if (hourMs === lastHourMs) return;
  lastHourMs = hourMs;

  timeLabel.textContent = new Date(nowMs).toLocaleString('en-US', {
    timeZone: 'Asia/Ulaanbaatar',
    hour12: false,
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  for (const s of stationSeries) {
    const value = valueAt(s.series, nowMs);
    if (value == null) {
      s.entity.point.color = Cesium.Color.fromCssColorString('#888888');
      s.entity.label.text = s.name;
    } else {
      const aqi = pm25ToAqi(value);
      s.entity.point.color = Cesium.Color.fromCssColorString(aqi.color);
      s.entity.label.text = `${aqi.aqi}\n${s.name}`;
    }
  }

  updateDistricts(nowMs);
}

// District colors follow the same clock, averaged over their stations.
function nearestWithSeries([lon, lat]) {
  let best = null;
  let bestDist = Infinity;
  for (const s of seriesByStationId.values()) {
    const dx = s.lon - lon;
    const dy = s.lat - lat;
    const dist = dx * dx + dy * dy;
    if (dist < bestDist) {
      bestDist = dist;
      best = s;
    }
  }
  return best;
}
function updateDistricts(nowMs) {
  if (!districtPrimitive) return;
  for (const district of districtInfo) {
    const values = [];
    for (const id of district.stationIds) {
      const s = seriesByStationId.get(id);
      if (!s) continue;
      const value = valueAt(s.series, nowMs);
      if (value != null) values.push(value);
    }
    if (!values.length) {
      // Fallback: nearest station that actually has a series in this window.
      const nearest = nearestWithSeries(district.centroid);
      if (nearest) {
        const value = valueAt(nearest.series, nowMs);
        if (value != null) values.push(value);
      }
    }
    if (!values.length) continue;

    const pm25 = values.reduce((a, b) => a + b, 0) / values.length;
    const aqi = pm25ToAqi(pm25);
    const color = pastel(aqi.color);
    for (const instanceId of district.instanceIds) {
      let attributes;
      try {
        // Throws until the primitive has been updated at least once.
        attributes = districtPrimitive.getGeometryInstanceAttributes(instanceId);
      } catch (err) {
        return;
      }
      if (attributes) {
        attributes.color = Cesium.ColorGeometryInstanceAttribute.toValue(color);
      }
    }
    district.label.label.text = `${district.name}  ${aqi.aqi}`;
  }
}

async function loadTimeseries() {
  const res = await fetch('/api/timeseries/');
  if (!res.ok) throw new Error(`timeseries fetch failed: ${res.status}`);
  const data = await res.json();

  for (const s of data.stations) {
    seriesByStationId.set(s.id, s);
    const entity = stationEntities[s.id];
    if (entity) {
      stationSeries.push({ entity, name: s.name, series: s.series });
    }
  }

  const times = stationSeries.flatMap((s) => [
    s.series[0][0],
    s.series[s.series.length - 1][0],
  ]);
  const startMs = Math.min(...times);
  const stopMs = Math.max(...times);

  viewer.clock.startTime = Cesium.JulianDate.fromDate(new Date(startMs));
  viewer.clock.stopTime = Cesium.JulianDate.fromDate(new Date(stopMs));
  viewer.clock.currentTime = Cesium.JulianDate.fromDate(new Date(startMs));
  viewer.clock.clockRange = Cesium.ClockRange.CLAMPED;
  viewer.clock.multiplier = 3600; // 1 real second = 1 simulated hour
  viewer.clock.shouldAnimate = true;

  viewer.scene.postUpdate.addEventListener(updateTime);
}

async function initStations() {
  await loadStations();
  await loadTimeseries();
}

initStations().catch((err) =>
  showError('Could not load station data. Is the backend running?')
);

function buildingHeight(props) {
  if (props.height) {
    const h = parseFloat(props.height);
    if (h > 0) return h;
  }
  if (props.building_levels) {
    const levels = parseFloat(props.building_levels);
    if (levels > 0) return levels * 3;
  }
  const defaults = {
    apartments: 15,
    commercial: 8,
    office: 9,
    retail: 6,
    school: 8,
    hospital: 10,
    ger: 2.5,
    house: 5,
  };
  return defaults[props.building] || 6;
}

function buildingColor(h) {
  const t = Math.min(Math.max(h / 30, 0), 1);
  const low = Cesium.Color.fromCssColorString('#97a4ab');
  const high = Cesium.Color.fromCssColorString('#dde3e7');
  return Cesium.Color.lerp(low, high, t, new Cesium.Color()).withAlpha(0.95);
}

async function loadBuildings(terrainProvider) {
  const res = await fetch('/buildings.geojson');
  if (!res.ok) throw new Error(`buildings fetch failed: ${res.status}`);
  const geojson = await res.json();

  const buildings = [];
  const centroids = [];
  for (const feature of geojson.features) {
    const props = feature.properties || {};
    const heightM = buildingHeight(props);
    const geom = feature.geometry;
    const polygons =
      geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    for (const polygon of polygons) {
      const positions = polygon[0].map(([lon, lat]) =>
        Cesium.Cartesian3.fromDegrees(lon, lat)
      );
      let cx = 0;
      let cy = 0;
      let cz = 0;
      for (const p of positions) {
        cx += p.x;
        cy += p.y;
        cz += p.z;
      }
      const n = positions.length;
      centroids.push(new Cesium.Cartesian3(cx / n, cy / n, cz / n));
      buildings.push({ positions, heightM });
    }
  }

  // Clamp each building's base to the actual terrain surface.
  // sampleTerrainMostDetailed takes Cartographic[], NOT Cartesian3[].
  const cartographics = centroids.map((c) =>
    Cesium.Cartographic.fromCartesian(c)
  );
  const sampled = await Cesium.sampleTerrainMostDetailed(
    terrainProvider,
    cartographics
  );

  const instances = [];
  for (let i = 0; i < buildings.length; i++) {
    const { positions, heightM } = buildings[i];
    const sampledHeight = sampled[i] ? sampled[i].height : undefined;
    const base = Number.isFinite(sampledHeight) ? sampledHeight : 0;
    instances.push(
      new Cesium.GeometryInstance({
        geometry: new Cesium.PolygonGeometry({
          polygonHierarchy: new Cesium.PolygonHierarchy(positions),
          height: base,
          extrudedHeight: base + heightM,
        }),
        attributes: {
          color: Cesium.ColorGeometryInstanceAttribute.fromColor(
            buildingColor(heightM)
          ),
        },
      })
    );
  }

  viewer.scene.primitives.add(
    new Cesium.Primitive({
      geometryInstances: instances,
      appearance: new Cesium.PerInstanceColorAppearance(),
      asynchronous: true,
    })
  );
}

async function loadDistricts() {
  const res = await fetch('/api/districts/');
  if (!res.ok) throw new Error(`districts fetch failed: ${res.status}`);
  const geojson = await res.json();

  const instances = [];
  geojson.features.forEach((feature, fi) => {
    const props = feature.properties;
    const color = pastel(props.color);
    const geom = feature.geometry;
    const polygons =
      geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    const instanceIds = [];
    polygons.forEach((polygon, pi) => {
      const instanceId = `district-${fi}-${pi}`;
      instanceIds.push(instanceId);
      instances.push(
        new Cesium.GeometryInstance({
          id: instanceId,
          geometry: new Cesium.PolygonGeometry({
            polygonHierarchy: new Cesium.PolygonHierarchy(
              polygon[0].map(([lon, lat]) => Cesium.Cartesian3.fromDegrees(lon, lat))
            ),
          }),
          attributes: {
            color: Cesium.ColorGeometryInstanceAttribute.fromColor(color),
          },
        })
      );
    });

    const [lon, lat] = props.centroid;
    const label = viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(lon, lat),
      label: {
        text: props.aqi != null ? `${props.name}  ${props.aqi}` : props.name,
        font: '600 13px sans-serif',
        fillColor: Cesium.Color.WHITE,
        showBackground: true,
        backgroundColor: Cesium.Color.fromCssColorString('#111111').withAlpha(0.75),
        backgroundPadding: new Cesium.Cartesian2(6, 4),
        disableDepthTestDistance: Number.POSITIVE_INFINITY,
        horizontalOrigin: Cesium.HorizontalOrigin.CENTER,
        heightReference: Cesium.HeightReference.CLAMP_TO_GROUND,
      },
    });

    districtInfo.push({
      name: props.name,
      instanceIds,
      label,
      centroid: props.centroid,
      stationIds: props.station_ids || [],
    });
  });

  districtPrimitive = new Cesium.GroundPrimitive({
    geometryInstances: instances,
    appearance: new Cesium.PerInstanceColorAppearance(),
    classificationType: Cesium.ClassificationType.TERRAIN,
  });
  viewer.scene.primitives.add(districtPrimitive);
}

loadDistricts().catch((err) =>
  showError('Could not load district data. Is the backend running?')
);

function setupClickHandler() {
  const handler = new Cesium.ScreenSpaceEventHandler(viewer.scene.canvas);
  handler.setInputAction((movement) => {
    const picked = viewer.scene.pick(movement.position);
    if (!Cesium.defined(picked) || !picked.id) return;
    const entity = picked.id;
    const entityId = entity.id || '';
    if (!entityId.startsWith('station-')) return;
    const openaqId = entityId.slice('station-'.length);

    // Fly to the clicked station.
    const position = entity.position.getValue(viewer.clock.currentTime);
    if (position) {
      const carto = Cesium.Cartographic.fromCartesian(position);
      viewer.camera.flyTo({
        destination: Cesium.Cartesian3.fromDegrees(
          Cesium.Math.toDegrees(carto.longitude),
          Cesium.Math.toDegrees(carto.latitude),
          1500
        ),
        duration: 1.0,
      });
    }

    // Load the inspection panel (server-rendered HTML) via HTMX.
    window.htmx.ajax('GET', `/api/stations/${openaqId}/panel/`, {
      target: '#stationPanel',
      swap: 'innerHTML',
    });
  }, Cesium.ScreenSpaceEventType.LEFT_CLICK);
}

setupClickHandler();
