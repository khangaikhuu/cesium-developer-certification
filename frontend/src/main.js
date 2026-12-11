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

async function setupImagery() {
  try {
    const imagery = await Cesium.ImageryProvider.fromWorldImagery();
    viewer.imageryLayers.removeAll();
    viewer.imageryLayers.addImageryProvider(imagery);
  } catch (err) {
    console.error('World imagery failed:', err);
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
  // World Terrain (elevation) via Cesium ion, then clamp buildings to it.
  viewer.scene.setTerrain(await Cesium.createWorldTerrainAsync());
  await loadBuildings();
}
init3D().catch((err) => console.error('3D setup failed:', err));

async function loadStations() {
  const res = await fetch('/api/stations/');
  if (!res.ok) throw new Error(`stations fetch failed: ${res.status}`);
  const data = await res.json();
  for (const s of data.stations) {
    const aqi = s.aqi;
    viewer.entities.add({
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
  }
}

loadStations().catch((err) => console.error('Failed to load stations:', err));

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

async function loadBuildings() {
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
  const sampled = await Cesium.sampleTerrainMostDetailed(
    viewer.terrainProvider,
    centroids
  );

  const instances = [];
  for (let i = 0; i < buildings.length; i++) {
    const { positions, heightM } = buildings[i];
    const base = sampled[i].height;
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
  for (const feature of geojson.features) {
    const props = feature.properties;
    const color = Cesium.Color.lerp(
      Cesium.Color.fromCssColorString(props.color),
      Cesium.Color.WHITE,
      0.45,
      new Cesium.Color()
    );
    const geom = feature.geometry;
    const polygons =
      geom.type === 'Polygon' ? [geom.coordinates] : geom.coordinates;
    for (const polygon of polygons) {
      const hierarchy = new Cesium.PolygonHierarchy(
        polygon[0].map(([lon, lat]) => Cesium.Cartesian3.fromDegrees(lon, lat))
      );
      instances.push(
        new Cesium.GeometryInstance({
          geometry: new Cesium.PolygonGeometry({ polygonHierarchy: hierarchy }),
          attributes: {
            color: Cesium.ColorGeometryInstanceAttribute.fromColor(color),
          },
        })
      );
    }
  }

  viewer.scene.primitives.add(
    new Cesium.GroundPrimitive({
      geometryInstances: instances,
      appearance: new Cesium.PerInstanceColorAppearance(),
      classificationType: Cesium.ClassificationType.TERRAIN,
    })
  );

  // District labels as separate entities, clamped to terrain.
  for (const feature of geojson.features) {
    const props = feature.properties;
    const [lon, lat] = props.centroid;
    viewer.entities.add({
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
  }
}

loadDistricts().catch((err) => console.error('Failed to load districts:', err));
