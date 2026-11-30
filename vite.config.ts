import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API_TARGET = process.env.API_TARGET ?? 'http://127.0.0.1:4000';
let customizationApiMismatchReported = false;

export default defineConfig({
  root: 'web',
  plugins: [react()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    host: '0.0.0.0',
    allowedHosts: ['.e2b.app'],
    port: 5173,
    proxy: {
      '/api': {
        target: API_TARGET,
        changeOrigin: true,
        configure: (proxy) => proxy.on('proxyRes', (response, request) => {
          if (!customizationApiMismatchReported && request.url?.split('?')[0] === '/api/storefront/customization' && response.statusCode === 404) {
            customizationApiMismatchReported = true;
            console.error(`[vite] The API target ${API_TARGET} does not expose /api/storefront/customization. Restart the current server against the matching branch database before reviewing storefront customization.`);
          }
        }),
      },
      '/uploads': { target: API_TARGET, changeOrigin: true },
    },
  },
});
