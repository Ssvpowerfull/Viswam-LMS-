/**
 * Generates Windows desktop icons from the SkillHour brand image.
 * Output: build/icon.png (512) + build/icon.ico (multi-size)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import pngToIco from 'png-to-ico';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const buildDir = path.join(__dirname, '..', 'build');
const sourceCandidates = [
  path.join(__dirname, '..', '..', 'client', 'public', 'skillhour.jpeg'),
  path.join(__dirname, '..', '..', 'client', 'public', 'logo.png'),
];

const source = sourceCandidates.find((p) => fs.existsSync(p));
if (!source) {
  throw new Error(`Brand image not found. Expected one of:\n${sourceCandidates.join('\n')}`);
}

fs.mkdirSync(buildDir, { recursive: true });

const pngSizes = [16, 32, 48, 64, 128, 256, 512];
const icoSizes = [16, 32, 48, 64, 128, 256];

const pngBuffers = await Promise.all(
  pngSizes.map((size) =>
    sharp(source)
      .resize(size, size, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png()
      .toBuffer(),
  ),
);

const icoBuffers = await Promise.all(
  icoSizes.map((size) =>
    sharp(source)
      .resize(size, size, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 0 } })
      .png()
      .toBuffer(),
  ),
);

const iconPngPath = path.join(buildDir, 'icon.png');
await sharp(pngBuffers[pngBuffers.length - 1]).toFile(iconPngPath);

const iconIcoPath = path.join(buildDir, 'icon.ico');
const icoBuffer = await pngToIco(icoBuffers);
fs.writeFileSync(iconIcoPath, icoBuffer);

console.log('Generated desktop icons from', source);
console.log('  ', iconPngPath);
console.log('  ', iconIcoPath);
