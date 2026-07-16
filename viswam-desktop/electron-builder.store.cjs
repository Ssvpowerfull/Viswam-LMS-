/**
 * electron-builder config for Microsoft Store AppX distribution.
 * Packaging only — does not alter application runtime behavior.
 *
 * Identity / publisher values are loaded from build/store.env (see build/store.env.example).
 */
const path = require('path');
const fs = require('fs');

const desktopRoot = __dirname;
const storeEnvPath = path.join(desktopRoot, 'build', 'store.env');
const storeEnvExamplePath = path.join(desktopRoot, 'build', 'store.env.example');

/** Partner Center Product Identity — single source of truth for Store packaging. */
const PARTNER_CENTER = {
  identityName: 'SkillHourbyViswamEdutech.SKILLHOUR',
  publisher: 'CN=82DB71AB-0532-4E1D-9712-21FD91E170EB',
  publisherDisplayName: 'Skill Hour by Viswam Edu tech',
  applicationId: 'SkillHour',
  displayName: 'SkillHour',
};

function loadStoreEnv() {
  const target = fs.existsSync(storeEnvPath) ? storeEnvPath : storeEnvExamplePath;
  require('dotenv').config({ path: target });
  if (!fs.existsSync(storeEnvPath)) {
    console.warn('[store] build/store.env not found — using build/store.env.example.');
  }
  return target;
}

loadStoreEnv();

const pkg = require('./package.json');

const identityName =
  process.env.VISWAM_STORE_IDENTITY_NAME?.trim() || PARTNER_CENTER.identityName;
const publisher = process.env.VISWAM_STORE_PUBLISHER?.trim() || PARTNER_CENTER.publisher;
const publisherDisplayName =
  process.env.VISWAM_STORE_PUBLISHER_DISPLAY_NAME?.trim() ||
  PARTNER_CENTER.publisherDisplayName;
const applicationId =
  process.env.VISWAM_STORE_APPLICATION_ID?.trim() || PARTNER_CENTER.applicationId;
const displayName =
  process.env.VISWAM_STORE_DISPLAY_NAME?.trim() || PARTNER_CENTER.displayName;
const minVersion = process.env.VISWAM_STORE_MIN_VERSION?.trim() || '10.0.17763.0';
const maxVersionTested =
  process.env.VISWAM_STORE_MAX_VERSION_TESTED?.trim() || '10.0.22621.0';
const languages = (process.env.VISWAM_STORE_LANGUAGES?.trim() || 'en-US')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

for (const [key, expected] of Object.entries(PARTNER_CENTER)) {
  const actual =
    key === 'identityName'
      ? identityName
      : key === 'publisher'
        ? publisher
        : key === 'publisherDisplayName'
          ? publisherDisplayName
          : key === 'applicationId'
            ? applicationId
            : displayName;
  if (actual !== expected) {
    throw new Error(
      `[store] Partner Center mismatch for ${key}: expected "${expected}", got "${actual}"`,
    );
  }
}

/** @type {import('electron-builder').Configuration} */
module.exports = {
  appId: pkg.build?.appId || 'com.viswam.lms.desktop',
  productName: pkg.build?.productName || 'SkillHour',
  copyright: pkg.build?.copyright || 'SkillHour by Viswam Edutech',
  directories: {
    output: process.env.VISWAM_STORE_OUTPUT_DIR?.trim() || 'release',
    buildResources: 'build',
  },
  afterPack: './scripts/after-pack-icon.cjs',
  appxManifestCreated: './scripts/patch-appx-manifest.cjs',
  files: pkg.build?.files || ['electron/**/*', 'config.default.json', 'package.json'],
  extraResources: pkg.build?.extraResources || [
    { from: 'INSTALL.md', to: 'INSTALL.md' },
    { from: 'build', to: 'build', filter: ['icon.png', 'icon.ico'] },
    { from: 'web-dist', to: 'web-dist', filter: ['**/*'] },
  ],
  win: {
    icon: 'icon.ico',
    target: [
      {
        target: 'appx',
        arch: ['x64'],
      },
    ],
    signAndEditExecutable: false,
  },
  appx: {
    applicationId,
    identityName,
    publisher,
    publisherDisplayName,
    displayName,
    artifactName: 'SkillHour.${ext}',
    languages,
    minVersion,
    maxVersionTested,
    backgroundColor: '#1a1a2e',
    showNameOnTiles: false,
    addAutoLaunchExtension: false,
    setBuildNumber: false,
  },
};
