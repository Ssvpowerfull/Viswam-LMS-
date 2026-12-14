import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const UPLOADS_DIR = path.resolve(__dirname, '../uploads');

async function existingDirectory(dirPath) {
  try {
    const stat = await fs.promises.stat(dirPath);
    if (stat.isDirectory()) return dirPath;
  } catch {
    /* missing or not a directory */
  }
  return path.dirname(dirPath);
}

function systemRootFor(targetPath) {
  if (process.platform === 'win32') {
    const root = path.parse(path.resolve(targetPath)).root;
    return root || null;
  }
  return '/';
}

/**
 * Same figures as `df`:
 * total = filesystem size (df Size)
 * used = bytes occupied by files (df Used)
 * free = bytes with no files, including the root reserve (df Size − Used)
 * available = bytes a new upload can use (df Avail)
 */
async function readVolume(targetPath) {
  const stat = await fs.promises.statfs(targetPath);
  const blockSize = Number(stat.bsize) || 4096;
  const totalBytes = Number(stat.blocks) * blockSize;
  const freeBytes = Number(stat.bfree) * blockSize;
  const availableBytes = Number(stat.bavail) * blockSize;
  const usedBytes = Math.max(0, totalBytes - freeBytes);
  const usedDenom = usedBytes + availableBytes;
  const usedPercent = usedDenom > 0 ? (usedBytes / usedDenom) * 100 : 0;
  // No folder path in the reply: the server's directory layout is not for the apps to show.
  return {
    totalBytes,
    usedBytes,
    freeBytes,
    availableBytes,
    usedPercent: Number(usedPercent.toFixed(1)),
  };
}

export async function readServerStorage() {
  const uploadsPath = await existingDirectory(UPLOADS_DIR);
  const uploads = await readVolume(uploadsPath);
  const volumes = [
    {
      id: 'uploads',
      label: 'Upload disk',
      ...uploads,
    },
  ];

  const systemRoot = systemRootFor(uploadsPath);
  if (systemRoot) {
    try {
      const [uploadsDev, systemDev] = await Promise.all([
        fs.promises.stat(uploadsPath),
        fs.promises.stat(systemRoot),
      ]);
      if (uploadsDev.dev !== systemDev.dev) {
        const system = await readVolume(systemRoot);
        volumes.push({
          id: 'system',
          label: 'System disk',
          ...system,
        });
      } else {
        volumes[0].label = 'Server disk';
      }
    } catch {
      /* uploads disk alone is still the disk videos write to */
    }
  }

  return {
    updatedAt: new Date().toISOString(),
    volumes,
  };
}

export async function getServerStorage(_req, res) {
  try {
    const data = await readServerStorage();
    return res.json({ success: true, data });
  } catch (err) {
    console.error('getServerStorage', err);
    return res.status(500).json({ success: false, message: 'Could not read server storage' });
  }
}
