/**
 * Builds ../client into viswam-desktop/web-dist for offline/bundled EXE mode.
 * Uses production API URLs (not Vercel /api proxy) so the desktop shell can call backends directly.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.join(__dirname, '..');
const clientRoot = path.join(desktopRoot, '..', 'client');
const outDir = path.join(desktopRoot, 'web-dist');

const env = {
  ...process.env,
  NODE_ENV: 'production',
  VITE_DESKTOP_BUILD: 'true',
  // Override in .env or shell before running if your APIs differ
  VITE_API_URL_PROD:
    process.env.VITE_API_URL_PROD || 'http://206.189.179.75:5000',
  VITE_ABACUS_API_URL_PROD:
    process.env.VITE_ABACUS_API_URL_PROD ||
    'https://viswam-abacus-backend-production.up.railway.app',
  VITE_MEDIA_BASE_URL:
    process.env.VITE_MEDIA_BASE_URL || 'http://206.189.179.75:5000',
};

function run(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} exited with ${code}`));
    });
  });
}

async function main() {
  if (!fs.existsSync(path.join(clientRoot, 'package.json'))) {
    throw new Error(`Client not found at ${clientRoot}`);
  }

  console.log('Building web client for desktop bundle…');
  console.log('  VITE_API_URL_PROD =', env.VITE_API_URL_PROD);
  console.log('  VITE_ABACUS_API_URL_PROD =', env.VITE_ABACUS_API_URL_PROD);

  await run('npm', ['run', 'build'], clientRoot);

  const clientDist = path.join(clientRoot, 'dist');
  if (!fs.existsSync(path.join(clientDist, 'index.html'))) {
    throw new Error('client/dist/index.html missing after build');
  }

  fs.rmSync(outDir, { recursive: true, force: true });
  fs.cpSync(clientDist, outDir, { recursive: true });
  console.log('Copied to', outDir);
  console.log('Set VISWAM_USE_BUNDLED_WEB=1 before building the EXE, or use default live Vercel URL.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
