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
