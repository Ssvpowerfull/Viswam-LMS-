#!/usr/bin/env node
/** Validate LG + Samsung TV app folders and dist packages before install. */
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const tvRoot = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const errors = [];
const ok = [];

function check(path, label) {
  if (!existsSync(path)) {
    errors.push(`Missing: ${label} (${path})`);
    return false;
  }
  ok.push(label);
  return true;
}

const lg = join(tvRoot, 'lg');
const samsung = join(tvRoot, 'samsung');
const dist = join(tvRoot, 'dist');
const ipk = join(dist, 'com.viswamedutech.skillhour.tv_1.0.0_all.ipk');
const wgt = join(dist, 'skillhour-tv-unsigned.wgt');

check(join(lg, 'appinfo.json'), 'LG appinfo.json');
check(join(lg, 'index.html'), 'LG index.html');
check(join(lg, 'icon.png'), 'LG icon.png');
check(join(lg, 'assets'), 'LG assets/');
check(join(samsung, 'config.xml'), 'Samsung config.xml');
check(join(samsung, 'index.html'), 'Samsung index.html');
check(join(samsung, 'icon.png'), 'Samsung icon.png');
check(ipk, 'LG IPK package');
check(wgt, 'Samsung WGT package');

if (existsSync(join(lg, 'appinfo.json'))) {
  const info = JSON.parse(readFileSync(join(lg, 'appinfo.json'), 'utf8'));
  ok.push(`App ID: ${info.id}`);
  ok.push(`Version: ${info.version}`);
}

if (existsSync(ipk)) {
  ok.push(`IPK size: ${Math.round(statSync(ipk).size / 1024)} KB`);
}
if (existsSync(wgt)) {
  ok.push(`WGT size: ${Math.round(statSync(wgt).size / 1024)} KB`);
}

console.log('\nSkillHour TV — verify\n');
ok.forEach((line) => console.log(`  OK  ${line}`));
if (errors.length) {
  errors.forEach((line) => console.log(`  ERR ${line}`));
  console.log('\nRun: npm run tv:package\n');
  process.exit(1);
}
console.log('\nAll checks passed. Ready for TV install.\n');
