const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

function safeScopeSegment(scope) {
  return String(scope || 'teacher').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function scopeDir(userDataPath, scope) {
  const dir = path.join(userDataPath, 'ott-offline', safeScopeSegment(scope));
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return dir;
}

function indexPath(userDataPath, scope) {
  return path.join(scopeDir(userDataPath, scope), 'index.json');
}

function readIndex(userDataPath, scope) {
  const file = indexPath(userDataPath, scope);
  if (!fs.existsSync(file)) return {};
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {
    return {};
  }
}

function writeIndex(userDataPath, scope, index) {
  fs.writeFileSync(indexPath(userDataPath, scope), JSON.stringify(index, null, 2), 'utf8');
}

function listOffline(userDataPath, scope) {
  const index = readIndex(userDataPath, scope);
  return Object.values(index)
    .filter((row) => row?.localPath && fs.existsSync(row.localPath))
    .sort((a, b) => String(b.downloadedAt).localeCompare(String(a.downloadedAt)));
}

function getOffline(userDataPath, scope, contentId) {
  const index = readIndex(userDataPath, scope);
  const row = index[String(contentId)];
  if (!row?.localPath || !fs.existsSync(row.localPath)) return null;
  return row;
}

function normalizeDownloadUrl(url) {
  let raw = String(url || '').trim();
  if (!raw) return '';
  raw = raw.replace(/^https?:\/\/https:\/\//i, 'https://');
  raw = raw.replace(/^https?:\/\/http:\/\//i, 'http://');
  if (raw.startsWith('//')) raw = `https:${raw}`;
  if (!/^https?:\/\//i.test(raw)) {
    try {
      return new URL(raw, 'http://68.183.90.4:5000').href;
    } catch {
      return '';
    }
  }
  try {
    const parsed = new URL(raw);
    if (parsed.hostname === 'https' || parsed.hostname === 'http') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

const activeDownloads = new Map();

function activeKey(scope, contentId) {
  return `${safeScopeSegment(scope)}::${String(contentId)}`;
}

function cancelDownload(userDataPath, scope, contentId) {
  const key = activeKey(scope, contentId);
  const active = activeDownloads.get(key);
  if (active?.req) {
    try {
      active.req.destroy();
    } catch {
      /* ignore */
    }
  }
  if (active?.destPath) {
    try {
      if (fs.existsSync(active.destPath)) fs.unlinkSync(active.destPath);
    } catch {
      /* ignore */
    }
  }
  activeDownloads.delete(key);
  return true;
}

function downloadRemote(url, destPath, headers, onProgress, trackKey) {
  return new Promise((resolve, reject) => {
    const absoluteUrl = normalizeDownloadUrl(url);
    if (!absoluteUrl) {
      reject(new Error('Invalid download URL'));
      return;
    }

    let target;
    try {
      target = new URL(absoluteUrl);
    } catch (err) {
      reject(err);
      return;
    }

    const lib = target.protocol === 'https:' ? https : http;
    const req = lib.get(
      absoluteUrl,
      { headers: headers || {}, timeout: 600000 },
      (res) => {
        if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
          downloadRemote(res.headers.location, destPath, headers, onProgress, trackKey)
            .then(resolve)
            .catch(reject);
          return;
        }
        if (res.statusCode < 200 || res.statusCode >= 300) {
          reject(new Error(`Download failed (HTTP ${res.statusCode})`));
          return;
        }

        const total = Number(res.headers['content-length'] || 0);
        let received = 0;
        const file = fs.createWriteStream(destPath);

        res.on('data', (chunk) => {
          received += chunk.length;
          if (onProgress && total > 0) {
            onProgress({ received, total, percent: Math.round((received / total) * 100) });
          }
        });

        res.pipe(file);
        file.on('finish', () => {
          file.close(() => {
            const stat = fs.statSync(destPath);
            if (!stat.size) {
              reject(new Error('Downloaded file is empty'));
              return;
            }
            if (onProgress) onProgress({ received: stat.size, total: stat.size, percent: 100 });
            resolve(stat.size);
          });
        });
        file.on('error', reject);
      },
    );
    req.on('error', (err) => {
      if (trackKey) activeDownloads.delete(trackKey);
      reject(err);
    });
    if (trackKey) {
      activeDownloads.set(trackKey, { req, destPath });
    }
  });
}

async function downloadToDevice(
  userDataPath,
  scope,
  contentId,
  remoteUrl,
  title,
  authToken,
  onProgress,
  meta = {},
) {
  const id = String(contentId);
  const existing = getOffline(userDataPath, scope, id);
  if (existing) return existing;

  const dir = scopeDir(userDataPath, scope);
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const destPath = path.join(dir, `${safeId}.mp4`);

  const headers = {};
  if (authToken && !remoteUrl.includes('token=')) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const trackKey = activeKey(scope, id);
  let bytes;
  try {
    bytes = await downloadRemote(remoteUrl, destPath, headers, onProgress, trackKey);
  } finally {
    activeDownloads.delete(trackKey);
  }

  const row = {
    contentId: id,
    localPath: destPath,
    title: title || 'Video',
    bytes,
    downloadedAt: new Date().toISOString(),
    classNumber: String(meta.classNumber || '').trim() || undefined,
    subjectName: String(meta.subjectName || '').trim() || undefined,
    productCode: String(meta.productCode || '').trim() || undefined,
  };

  const index = readIndex(userDataPath, scope);
  index[id] = row;
  writeIndex(userDataPath, scope, index);
  return row;
}

function deleteOffline(userDataPath, scope, contentId) {
  const id = String(contentId);
  const index = readIndex(userDataPath, scope);
  const row = index[id];
  if (row?.localPath && fs.existsSync(row.localPath)) {
    try {
      fs.unlinkSync(row.localPath);
    } catch {
      /* ignore */
    }
  }
  delete index[id];
  writeIndex(userDataPath, scope, index);
  return true;
}

module.exports = {
  listOffline,
  getOffline,
  downloadToDevice,
  cancelDownload,
  deleteOffline,
  getStorageStats(userDataPath, scope) {
    const rows = listOffline(userDataPath, scope);
    const bytes = rows.reduce((sum, row) => sum + (Number(row.bytes) || 0), 0);
    return { count: rows.length, bytes };
  },
};
