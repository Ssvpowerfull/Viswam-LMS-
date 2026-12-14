import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

const clientRoot = import.meta.dirname;
const tvRoot = path.resolve(clientRoot, 'tv');

/**
 * TV apps call the LMS API directly (no Vercel /api proxy on the TV).
 * HUI-020: a packaged TV build must use an HTTPS API (`VITE_API_URL_PROD=https://…`); the dev server may use local HTTP.
 */
export function resolveTvApiUrl(command: 'build' | 'serve', raw = process.env.VITE_API_URL_PROD): string {
  const apiUrl = raw?.trim() ?? '';
  if (command === 'build' && !apiUrl.startsWith('https://')) {
    throw new Error(
      `TV production build needs VITE_API_URL_PROD=https://<api-domain> (got "${apiUrl || 'unset'}"). Plain HTTP is not allowed in packaged TV apps.`,
    );
  }
  return apiUrl || 'http://localhost:5000';
}

/** Standalone TV build → `client/tv/www/` (Samsung WGT + LG IPK packaging). */
export default defineConfig(({ command }) => ({
  root: tvRoot,
  plugins: [
    react(),
    {
      // tv/index.html loads ../src/tv/main.tsx. The build resolves that from the file, but the dev server
      // turns it into /src/... under tv/; point it at client/src so `npm run dev:tv` loads.
      name: 'tv-dev-client-src',
      apply: 'serve',
      resolveId: (id: string) => (id.startsWith('/src/') ? path.resolve(clientRoot, id.slice(1)) : null),
    },
  ],
  resolve: {
    alias: {
      '@': path.resolve(clientRoot, 'src'),
    },
  },
  publicDir: path.resolve(clientRoot, 'public'),
  define: {
    'import.meta.env.VITE_TV_BUILD': JSON.stringify('true'),
    'import.meta.env.VITE_API_URL_PROD': JSON.stringify(resolveTvApiUrl(command)),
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
}));
