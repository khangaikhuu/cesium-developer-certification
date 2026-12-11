import 'htmx.org';
import * as Cesium from 'cesium';
import 'cesium/Build/Cesium/Widgets/widgets.css';
import './style.css';

// Optional: set if you have a Cesium ion token (see .env.example).
// Required later for World Terrain + OSM Buildings (issue #2).
const ionToken = import.meta.env.VITE_CESIUM_ION_TOKEN;
if (ionToken) {
  Cesium.Ion.defaultAccessToken = ionToken;
}

const viewer = new Cesium.Viewer('cesiumContainer', {
  // OSM imagery needs no ion token — good default until a token is added.
  imageryProvider: new Cesium.OpenStreetMapImageryProvider({
    url: 'https://tile.openstreetmap.org/',
  }),
  baseLayerPicker: false,
  geocoder: false,
});

// Home view over Ulaanbaatar (Sükhbaatar Square).
viewer.camera.setView({
  destination: Cesium.Cartesian3.fromDegrees(106.9176, 47.9181, 40000),
});

async function init3D() {
  // World Terrain = elevation (via Cesium ion). Cesium's OSM Buildings has no UB
  // coverage, so we extrude OSM building footprints ourselves (loadBuildings).
  viewer.scene.setTerrain(await Cesium.createWorldTerrainAsync());
}
init3D().catch((err) => console.error('3D setup failed:', err));

async function loadStations() {
  const res = await fetch('/api/stations/');
  if (!res.ok) {
    throw new Error(`stations fetch failed: ${res.status}`);
  }
  const data = await res.json();
  for (const s of data.stations) {
    viewer.entities.add({
      position: Cesium.Cartesian3.fromDegrees(s.lon, s.lat),
      point: {
        pixelSize: 10,
        color: Cesium.Color.fromCssColorString(s.aqi ? s.aqi.color : '#888888'),
        outlineColor: Cesium.Color.WHITE,
        outlineWidth: 1,
      },
      name: s.name,
    });
  }
}

loadStations().catch((err) => console.error('Failed to load stations:', err));

// Height in meters from OSM tags, falling back to a per-type default.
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

async function loadBuildings() {
  const res = await fetch('/buildings.geojson');
  if (!res.ok) {
    throw new Error(`buildings fetch failed: ${res.status}`);
  }
  const geojson = await res.json();

  const color = Cesium.ColorGeometryInstanceAttribute.fromColor(
    Cesium.Color.fromCssColorString('#b8c4cc').withAlpha(0.9)
  );
  const instances = [];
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
      instances.push(
        new Cesium.GeometryInstance({
          geometry: new Cesium.PolygonGeometry({
            polygonHierarchy: new Cesium.PolygonHierarchy(positions),
            height: 0,
            extrudedHeight: heightM,
          }),
          attributes: { color },
        })
      );
    }
  }
  viewer.scene.primitives.add(
    new Cesium.Primitive({
      geometryInstances: instances,
      appearance: new Cesium.PerInstanceColorAppearance({ flat: true }),
      asynchronous: true,
    })
  );
}

loadBuildings().catch((err) => console.error('Failed to load buildings:', err));
