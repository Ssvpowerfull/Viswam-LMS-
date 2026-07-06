/**
 * Start desktop app against local backend (http://localhost:5000).
 * Run backend first: cd ../backend && npm run dev
 */
import { spawn } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.join(__dirname, '..');

const env = {
  ...process.env,
  VISWAM_API_URL: 'http://localhost:5000',
  VISWAM_USE_BUNDLED_WEB: '1',
  VISWAM_USE_LOCAL_API: '1',
};

console.log('VISWAM desktop — local API mode');
console.log('  API proxy target: http://localhost:5000');
console.log('  Ensure backend is running: cd backend && npm run dev');
console.log('');

const child = spawn('npx', ['electron', '.', '--dev'], {
  cwd: desktopRoot,
  env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

child.on('exit', (code) => process.exit(code ?? 0));
