#!/usr/bin/env node
/**
 * Electron's postinstall uses extract-zip, which can stop after the first file on
 * Node 24+. Re-extract with PowerShell on Windows when the binary is missing.
 */
const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const electronDir = path.join(__dirname, '..', 'node_modules', 'electron');
const distDir = path.join(electronDir, 'dist');
const pathFile = path.join(electronDir, 'path.txt');
const platformPath = process.platform === 'win32' ? 'electron.exe' : 'electron';
const executablePath = path.join(distDir, platformPath);

function isElectronInstalled() {
  try {
    const { version } = require(path.join(electronDir, 'package.json'));
    const installedVersion = fs
      .readFileSync(path.join(distDir, 'version'), 'utf-8')
      .replace(/^v/, '');
    return (
      installedVersion === version &&
      fs.readFileSync(pathFile, 'utf-8') === platformPath &&
      fs.existsSync(executablePath)
    );
  } catch {
    return false;
  }
}

async function downloadZip(version) {
  const { downloadArtifact } = require('@electron/get');
  return downloadArtifact({
    version,
    artifactName: 'electron',
    platform: process.platform,
    arch: process.arch,
  });
}

function extractOnWindows(zipPath, targetDir) {
  fs.mkdirSync(targetDir, { recursive: true });
  const ps = [
    '$ErrorActionPreference = "Stop"',
    `Expand-Archive -Path '${zipPath.replace(/'/g, "''")}' -DestinationPath '${targetDir.replace(/'/g, "''")}' -Force`,
  ].join('; ');
  execFileSync(
    'powershell.exe',
    ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-Command', ps],
    { stdio: 'inherit' }
  );
}

async function main() {
  if (!fs.existsSync(electronDir)) return;
  if (isElectronInstalled()) return;

  const { version } = require(path.join(electronDir, 'package.json'));
  console.log(`[ensure-electron] Installing Electron ${version} binary...`);

  const zipPath = await downloadZip(version);

  if (process.platform === 'win32') {
    fs.rmSync(distDir, { recursive: true, force: true });
    extractOnWindows(zipPath, distDir);
  } else {
    const extract = require('extract-zip');
    fs.rmSync(distDir, { recursive: true, force: true });
    await extract(zipPath, { dir: distDir });
  }

  fs.writeFileSync(pathFile, platformPath);

  if (!fs.existsSync(executablePath)) {
    throw new Error(`Electron binary not found at ${executablePath}`);
  }

  console.log('[ensure-electron] Electron binary ready.');
}

main().catch((err) => {
  console.error('[ensure-electron]', err.message || err);
  process.exit(1);
});
