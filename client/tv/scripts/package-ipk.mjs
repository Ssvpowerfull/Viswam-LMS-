#!/usr/bin/env node
/**
 * Build LG webOS .ipk (ar archive: debian-binary + control.tar.gz + data.tar.gz).
 * Output: client/tv/dist/com.viswamedutech.skillhour.tv_1.0.0_all.ipk
 */
import {
  createWriteStream,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import { join, posix } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';

const __dirname = fileURLToPath(new URL('.', import.meta.url));
const tvRoot = join(__dirname, '..');
const appDir = join(tvRoot, 'lg');
const outDir = join(tvRoot, 'dist');
const appinfo = JSON.parse(readFileSync(join(appDir, 'appinfo.json'), 'utf8'));
const pkgId = appinfo.id;
const version = appinfo.version;
const outFile = join(outDir, `${pkgId}_${version}_all.ipk`);

const SKIP = new Set(['www', 'appinfo.json']);

function listFiles(dir, base = dir) {
  const entries = [];
  for (const name of readdirSync(dir)) {
    if (SKIP.has(name)) continue;
    const full = join(dir, name);
    if (statSync(full).isDirectory()) {
      entries.push(...listFiles(full, base));
    } else {
      entries.push({
        full,
        rel: posix.join('.', posix.relative(base, full).replace(/\\/g, '/')),
      });
    }
  }
  return entries;
}

function buildTar(fileEntries) {
  const blocks = [];
  for (const { full, rel } of fileEntries) {
    const data = readFileSync(full);
    const header = Buffer.alloc(512, 0);
    const name = rel.length > 100 ? rel.slice(-100) : rel;
    header.write(name, 0, 100, 'utf8');
    header.write('0000644\0', 100, 8, 'utf8');
    header.write('0000000\0', 108, 8, 'utf8');
    header.write('0000000\0', 116, 8, 'utf8');
    header.write(data.length.toString(8).padStart(11, '0') + '\0', 124, 12, 'utf8');
    header.write(Math.floor(Date.now() / 1000).toString(8).padStart(11, '0') + '\0', 136, 12, 'utf8');
    let sum = 0;
    for (let i = 0; i < 512; i++) sum += header[i];
    header.write(sum.toString(8).padStart(6, '0') + '\0 ', 148, 8, 'utf8');
    header.write('ustar\0', 257, 6, 'utf8');
    blocks.push(header, data);
    const rem = data.length % 512;
    if (rem) blocks.push(Buffer.alloc(512 - rem));
  }
  blocks.push(Buffer.alloc(512));
  return Buffer.concat(blocks);
}

function writeAr(outPath, members) {
  const out = createWriteStream(outPath);
  for (const { name, data } of members) {
    const header = Buffer.alloc(60, 0);
    header.write(name, 0);
    header.write(data.length.toString(10).padEnd(10), 48);
    header.write('`\n', 58);
    out.write(header);
    out.write(data);
    if (data.length % 2) out.write(Buffer.alloc(1));
  }
  out.end();
  return new Promise((resolve, reject) => {
    out.on('finish', resolve);
    out.on('error', reject);
  });
}

async function main() {
  if (!existsSync(join(appDir, 'index.html'))) {
    console.error('Missing lg/index.html — run: npm run tv:build');
    process.exit(1);
  }

  mkdirSync(outDir, { recursive: true });
  const tmp = mkdtempSync(join(tmpdir(), 'skillhour-ipk-'));
  const controlPath = join(tmp, 'control');
  const files = listFiles(appDir);

  let totalSize = 0;
  for (const f of files) totalSize += statSync(f.full).size;

  writeFileSync(
    controlPath,
    [
      `Package: ${pkgId}`,
      `Version: ${version}`,
      'Architecture: all',
      `Maintainer: ${appinfo.vendor || 'Viswam Edutech'}`,
      `Installed-Size: ${Math.ceil(totalSize / 1024)}`,
      'Description: SkillHour TV by Viswam Edutech',
    ].join('\n'),
  );

  const controlTar = buildTar([{ full: controlPath, rel: './control' }]);
  const dataTar = buildTar(files.map((f) => ({ full: f.full, rel: f.rel })));

  await writeAr(outFile, [
    { name: 'debian-binary', data: Buffer.from('2.0\n') },
    { name: 'control.tar.gz', data: gzipSync(controlTar) },
    { name: 'data.tar.gz', data: gzipSync(dataTar) },
  ]);

  rmSync(tmp, { recursive: true, force: true });
  console.log(`Created ${outFile}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
