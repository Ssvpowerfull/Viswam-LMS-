/**
 * Run EAS Build from mobile/ in this monorepo.
 * Uses default git packaging + repo-root .easignore (only mobile/ is uploaded).
 * Do NOT set EAS_NO_VCS — EAS expects build/mobile/package.json on the worker.
 */
const { spawnSync } = require('node:child_process');
const path = require('node:path');

const mobileRoot = path.resolve(__dirname, '..');
const args = process.argv.slice(2);

const easArgs = ['eas', 'build', ...args, '--non-interactive'];
if (!args.includes('--no-wait') && !args.includes('--wait')) {
  easArgs.push('--no-wait');
}

const result = spawnSync('npx', easArgs, {
  cwd: mobileRoot,
  env: process.env,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});

process.exit(result.status ?? 1);
