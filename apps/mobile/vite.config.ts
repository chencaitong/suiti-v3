import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import legacy from '@vitejs/plugin-legacy';

export default defineConfig({
  base: './',
  plugins: [
    react(),
    legacy({
      // Android 8.0 (API 26) ships with Chrome 61+ WebView
      targets: ['chrome >= 61', 'android >= 8'],
      modernPolyfills: true,
    }),
  ],
  build: {
    target: 'es2017',
    outDir: 'dist',
    assetsInlineLimit: 4096,
  },
  server: {
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: true,
      },
    },
  },
});
