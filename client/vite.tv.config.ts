import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const clientRoot = import.meta.dirname;
const tvRoot = path.resolve(clientRoot, 'tv');

/** TV apps call the LMS API directly (no Vercel /api proxy on the TV). */
if (!process.env.VITE_API_URL_PROD?.trim()) {
  process.env.VITE_API_URL_PROD = 'http://68.183.90.4:5000';
}

/** Standalone TV build → `client/tv/www/` (Samsung WGT + LG IPK packaging). */
export default defineConfig({  root: tvRoot,
  plugins: [react()],
  resolve: {
    alias: {
      '@': path.resolve(clientRoot, 'src'),
    },
  },
  publicDir: path.resolve(clientRoot, 'public'),
  define: {
    'import.meta.env.VITE_TV_BUILD': JSON.stringify('true'),
    'import.meta.env.VITE_API_URL_PROD': JSON.stringify(
      process.env.VITE_API_URL_PROD?.trim() || 'http://68.183.90.4:5000',
    ),
  },
  base: './',
  build: {
    outDir: 'www',
    emptyOutDir: true,
    minify: 'esbuild',
    rollupOptions: {
      input: path.resolve(tvRoot, 'index.html'),
    },
  },
  server: {
    host: true,
    port: 5174,
    open: '/index.html',
    proxy: {
      '/api': {
        target: process.env.VITE_BACKEND_URL || 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
      '/uploads': {
        target: process.env.VITE_BACKEND_URL || 'http://localhost:5000',
        changeOrigin: true,
        secure: false,
      },
    },
  },
});
