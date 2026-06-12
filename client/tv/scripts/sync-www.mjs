#!/usr/bin/env node
/**
 * Copy shared TV web build (tv/www) into Samsung + LG packaging folders.
 * Usage: node tv/scripts/sync-www.mjs
 */
import { cpSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const tvRoot = path.resolve(__dirname, '..');
const www = path.join(tvRoot, 'www');
/** Samsung/LG packages load index.html from project root (www copied into package folder). */
const targets = [path.join(tvRoot, 'samsung'), path.join(tvRoot, 'lg')];

function copyWwwIntoPackage(destPackageRoot) {
  const entries = ['index.html', 'assets'];
  for (const name of entries) {
    const src = path.join(www, name);
    if (!existsSync(src)) continue;
    const dest = path.join(destPackageRoot, name);
    if (existsSync(dest)) rmSync(dest, { recursive: true, force: true });
    cpSync(src, dest, { recursive: true });
  }
}

if (!existsSync(www)) {
  console.error('Missing tv/www — run: npm run build:tv');
  process.exit(1);
}

for (const dest of targets) {
  mkdirSync(dest, { recursive: true });
  copyWwwIntoPackage(dest);
  console.log(`Synced build → ${dest}`);
}

console.log('Done. Package with Tizen Studio (samsung) or ares-package (lg).');
