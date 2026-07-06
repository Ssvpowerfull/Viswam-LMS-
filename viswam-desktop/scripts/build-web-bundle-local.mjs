/**
 * Build desktop web-dist with local API media origin (localhost:5000).
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const script = path.join(__dirname, 'build-web-bundle.mjs');

const env = {
  ...process.env,
  VISWAM_API_URL: 'http://localhost:5000',
  VITE_MEDIA_BASE_URL: 'http://localhost:5000',
};

console.log('Building desktop bundle for LOCAL API (localhost:5000)…');

const child = spawn(process.execPath, [script], {
  env,
  stdio: 'inherit',
});

child.on('exit', (code) => process.exit(code ?? 0));
