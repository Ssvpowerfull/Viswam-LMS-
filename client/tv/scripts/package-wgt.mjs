#!/usr/bin/env node
/**
 * Build Samsung Tizen .wgt (unsigned ZIP — sign with Tizen Studio before TV install).
 * Output: client/tv/dist/skillhour-tv-unsigned.wgt
 */
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const tvRoot = join(__dirname, '..');
const appDir = join(tvRoot, 'samsung');
const outDir = join(tvRoot, 'dist');
const outFile = join(outDir, 'skillhour-tv-unsigned.wgt');

const INCLUDE = ['config.xml', 'index.html', 'icon.png'];
const SKIP_DIRS = new Set(['www', '.settings']);

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
  }
  return ~c >>> 0;
}

function collectFiles(dir, base = appDir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    if (SKIP_DIRS.has(name)) continue;
    const full = join(dir, name);
    const rel = relative(base, full).replace(/\\/g, '/');
    if (statSync(full).isDirectory()) {
      out.push(...collectFiles(full, base));
    } else if (INCLUDE.includes(name) || rel.startsWith('assets/')) {
      out.push({ full, rel });
    } else if (name === 'config.xml' || name === 'icon.png') {
      out.push({ full, rel });
    }
  }
  // ensure root files
  for (const name of INCLUDE) {
    const full = join(base, name);
    if (existsSync(full) && !out.some((f) => f.rel === name)) out.push({ full, rel: name });
  }
  return out;
}

function zipStore(files) {
  const parts = [];
  const central = [];
  let offset = 0;

  for (const { full, rel } of files) {
    const data = readFileSync(full);
    const compressed = deflateRawSync(data);
    const nameBuf = Buffer.from(rel, 'utf8');
    const local = Buffer.alloc(30 + nameBuf.length + compressed.length);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(8, 6); // deflate
    local.writeUInt16LE(0, 8);
    local.writeUInt16LE(0, 10);
    local.writeUInt16LE(0, 12);
    local.writeUInt32LE(crc32(data), 14);
    local.writeUInt32LE(compressed.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    local.writeUInt16LE(0, 28);
    nameBuf.copy(local, 30);
    compressed.copy(local, 30 + nameBuf.length);
    parts.push(local);

    const cd = Buffer.alloc(46 + nameBuf.length);
    cd.writeUInt32LE(0x02014b50, 0);
    cd.writeUInt16LE(20, 4);
    cd.writeUInt16LE(20, 6);
    cd.writeUInt16LE(8, 8);
    cd.writeUInt16LE(0, 10);
    cd.writeUInt16LE(0, 12);
    cd.writeUInt16LE(0, 14);
    cd.writeUInt32LE(crc32(data), 16);
    cd.writeUInt32LE(compressed.length, 20);
    cd.writeUInt32LE(data.length, 24);
    cd.writeUInt16LE(nameBuf.length, 28);
    cd.writeUInt16LE(0, 30);
    cd.writeUInt16LE(0, 32);
    cd.writeUInt16LE(0, 34);
    cd.writeUInt16LE(0, 36);
    cd.writeUInt32LE(0, 38);
    cd.writeUInt32LE(offset, 42);
    nameBuf.copy(cd, 46);
    central.push(cd);
    offset += local.length;
  }

  const centralBuf = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(0, 4);
  end.writeUInt16LE(0, 6);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(centralBuf.length, 12);
  end.writeUInt32LE(offset, 16);
  end.writeUInt16LE(0, 20);
  return Buffer.concat([...parts, centralBuf, end]);
}

async function main() {
  if (!existsSync(join(appDir, 'config.xml'))) {
    console.error('Missing samsung/config.xml');
    process.exit(1);
  }
  mkdirSync(outDir, { recursive: true });
  const files = collectFiles(appDir);
  if (!files.some((f) => f.rel === 'index.html')) {
    console.error('Missing samsung/index.html — run: npm run tv:build');
    process.exit(1);
  }
  const zip = zipStore(files);
  await new Promise((resolve, reject) => {
    const ws = createWriteStream(outFile);
    ws.on('finish', resolve);
    ws.on('error', reject);
    ws.end(zip);
  });
  console.log(`Created ${outFile}`);
  console.log('Note: Sign this WGT in Tizen Studio (Certificate Manager) before installing on Samsung TV.');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
