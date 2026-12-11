import { defineConfig } from 'vite';
import cesium from 'vite-plugin-cesium';

export default defineConfig({
  plugins: [cesium()],
  server: {
    host: true,
    port: 5173,
    proxy: {
      // Vite dev server runs in Docker; reach Django via its service name
      '/api': 'http://web:8000',
    },
  },
});
