/**
 * Microsoft Store AppX release build pipeline.
 * Packaging only — bundles web-dist and runs electron-builder with electron-builder.store.cjs.
 */
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const desktopRoot = path.join(__dirname, '..');
const storeEnvPath = path.join(desktopRoot, 'build', 'store.env');
const storeEnvExamplePath = path.join(desktopRoot, 'build', 'store.env.example');
const appxAssetsDir = path.join(desktopRoot, 'build', 'appx');
const releaseDir = path.join(desktopRoot, 'release');

/** Partner Center Product Identity — must match AppxManifest.xml and store.env */
const PARTNER_CENTER = {
  VISWAM_STORE_IDENTITY_NAME: 'SkillHourbyViswamEdutech.SKILLHOUR',
  VISWAM_STORE_PUBLISHER: 'CN=82DB71AB-0532-4E1D-9712-21FD91E170EB',
  VISWAM_STORE_PUBLISHER_DISPLAY_NAME: 'Skill Hour by Viswam Edu tech',
  VISWAM_STORE_APPLICATION_ID: 'SkillHour',
  VISWAM_STORE_DISPLAY_NAME: 'SkillHour',
};

const REQUIRED_APPX_ASSETS = [
  { file: 'StoreLogo.png', width: 50, height: 50 },
  { file: 'Square150x150Logo.png', width: 150, height: 150 },
  { file: 'Square44x44Logo.png', width: 44, height: 44 },
  { file: 'Wide310x150Logo.png', width: 310, height: 150 },
  { file: 'LargeTile.png', width: 310, height: 310 },
  { file: 'SplashScreen.png', width: 620, height: 300 },
];

function parseEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    const value = trimmed.slice(eq + 1).trim();
    out[key] = value;
  }
  return out;
}

function validateAppxAssets() {
  const issues = [];
  for (const asset of REQUIRED_APPX_ASSETS) {
    const full = path.join(appxAssetsDir, asset.file);
    if (!fs.existsSync(full)) {
      issues.push(`Missing asset: build/appx/${asset.file}`);
    }
  }
  return issues;
}

function run(cmd, args, cwd, env = process.env) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, {
      cwd,
      env,
      stdio: 'inherit',
      shell: process.platform === 'win32',
    });
    child.on('exit', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(' ')} exited with ${code}`));
    });
  });
}

async function main() {
  console.log('=== SkillHour Microsoft Store AppX build ===\n');

  const envSource = fs.existsSync(storeEnvPath) ? storeEnvPath : storeEnvExamplePath;
  console.log(`Store env: ${path.relative(desktopRoot, envSource)}`);

  const storeEnv = parseEnvFile(envSource);
  for (const [key, expected] of Object.entries(PARTNER_CENTER)) {
    const actual = storeEnv[key]?.trim() || '';
    if (actual !== expected) {
      console.error(`[store] Partner Center mismatch in ${path.relative(desktopRoot, envSource)}`);
      console.error(`  ${key}: expected "${expected}", got "${actual || '(missing)'}"`);
      process.exit(1);
    }
  }
  console.log('Partner Center identity: OK');

  const assetIssues = validateAppxAssets();
  if (assetIssues.length) {
    console.error('AppX asset validation failed:');
    for (const issue of assetIssues) console.error(`  - ${issue}`);
    process.exit(1);
  }
  console.log('AppX visual assets: OK (6/6 present in build/appx/)');

  const buildEnv = {
    ...process.env,
    CSC_IDENTITY_AUTO_DISCOVERY: 'false',
    VITE_MEDIA_BASE_URL:
      storeEnv.VITE_MEDIA_BASE_URL ||
      process.env.VITE_MEDIA_BASE_URL ||
      'https://skillhour-api-production.up.railway.app', // HUI-018: HTTPS only; real domain pending (B1)
  };

  console.log('\nStep 1/3: Generate app icon…');
  await run('npm', ['run', 'generate-icon'], desktopRoot, buildEnv);

  console.log('\nStep 2/3: Build web bundle (web-dist/)…');
  await run('node', ['scripts/build-web-bundle.mjs'], desktopRoot, buildEnv);

  console.log('\nStep 3/3: Package AppX (electron-builder)…');
  const outputDirs = ['release', 'release-store'];
  let built = false;
  for (const outDir of outputDirs) {
    try {
      await run(
        'npx',
        [
          'electron-builder',
          '--config',
          'electron-builder.store.cjs',
          '--win',
          'appx',
        ],
        desktopRoot,
        { ...buildEnv, VISWAM_STORE_OUTPUT_DIR: outDir },
      );
      built = true;
      if (outDir !== 'release') {
        const src = path.join(desktopRoot, outDir, 'SkillHour.appx');
        const dest = path.join(desktopRoot, 'release', 'SkillHour.appx');
        fs.mkdirSync(path.join(desktopRoot, 'release'), { recursive: true });
        fs.copyFileSync(src, dest);
        console.log(`Copied ${outDir}/SkillHour.appx → release/SkillHour.appx`);
      }
      break;
    } catch (err) {
      if (outDir === outputDirs[outputDirs.length - 1]) throw err;
      console.warn(`[store] Build to ${outDir}/ failed (${err.message}) — retrying alternate output dir…`);
    }
  }
  if (!built) throw new Error('AppX build failed');

  const appxPath = path.join(releaseDir, 'SkillHour.appx');
  if (!fs.existsSync(appxPath)) {
    const candidates = fs.existsSync(releaseDir)
      ? fs.readdirSync(releaseDir).filter((f) => f.endsWith('.appx'))
      : [];
    if (candidates.length === 1) {
      console.log(`\nBuilt: release/${candidates[0]} (expected SkillHour.appx name)`);
    } else {
      throw new Error(`Expected release/SkillHour.appx — found: ${candidates.join(', ') || 'none'}`);
    }
  } else {
    const stat = fs.statSync(appxPath);
    console.log(`\nBuilt: release/SkillHour.appx (${(stat.size / 1024 / 1024).toFixed(2)} MB)`);
  }

  console.log('\nRun build-store.ps1 report section or inspect release/ for manifest validation.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
