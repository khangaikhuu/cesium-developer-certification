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
  // World Terrain = elevation; OSM Buildings = 3D buildings (both via Cesium ion).
  viewer.scene.setTerrain(await Cesium.createWorldTerrainAsync());
  viewer.scene.primitives.add(await Cesium.createOsmBuildingsAsync());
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
