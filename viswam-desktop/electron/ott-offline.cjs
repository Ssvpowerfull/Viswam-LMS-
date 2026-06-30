const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

function safeScopeSegment(scope) {
  return String(scope || 'teacher').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function splitStorageScope(scope) {
  const raw = String(scope || 'teacher');
  const colon = raw.indexOf(':');
  if (colon === -1) return { role: raw, accountId: null };
  const accountId = raw.slice(colon + 1).trim();
  return { role: raw.slice(0, colon), accountId: accountId || null };
}

function scopesForLookup(userDataPath, scope) {
  const { role, accountId } = splitStorageScope(scope);
  if (accountId) return [`${role}:${accountId}`, role];
  return [role, ...discoverRoleScopedFolders(userDataPath, role)];
}

function discoverRoleScopedFolders(userDataPath, role) {
  const base = path.join(userDataPath, 'ott-offline');
  if (!fs.existsSync(base)) return [];

  const roleSeg = safeScopeSegment(role);
  const scopes = [];
  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const name = entry.name;
    if (name === roleSeg) continue;
    if (!name.startsWith(`${roleSeg}_`)) continue;
    const accountId = name.slice(roleSeg.length + 1);
    if (accountId) scopes.push(`${role}:${accountId}`);
  }
  return scopes;
}

function recoverOrphanedFiles(userDataPath, scope) {
  const dir = scopeDir(userDataPath, scope);
  const index = readIndex(userDataPath, scope);
  let changed = false;

  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.mp4')) continue;
    const localPath = path.join(dir, file);
    const known = Object.values(index).some((row) => row?.localPath === localPath);
    if (known) continue;

    let stat;
    try {
      stat = fs.statSync(localPath);
    } catch {
      continue;
    }
    if (!stat.size) continue;

    const fileKey = file.replace(/\.mp4$/i, '');
    const contentId =
      Object.keys(index).find((id) => id.replace(/[^a-zA-Z0-9_-]/g, '_') === fileKey) || fileKey;

    if (index[contentId]?.localPath === localPath) continue;

    index[contentId] = {
      contentId,
      localPath,
      title: index[contentId]?.title || 'Recovered download',
      bytes: stat.size,
      downloadedAt: index[contentId]?.downloadedAt || stat.mtime.toISOString(),
      classNumber: index[contentId]?.classNumber,
      subjectName: index[contentId]?.subjectName,
      productCode: index[contentId]?.productCode,
    };
    changed = true;
  }

  if (changed) writeIndex(userDataPath, scope, index);
}

function migrateLegacyOfflineToScoped(userDataPath, role, accountId) {
  const scoped = `${role}:${accountId}`;
  const legacyIndex = readIndex(userDataPath, role);
  if (!Object.keys(legacyIndex).length) return;

  const scopedIndex = readIndex(userDataPath, scoped);
  let changed = false;
  for (const [contentId, row] of Object.entries(legacyIndex)) {
    if (!row?.localPath || scopedIndex[contentId]) continue;
    if (!fs.existsSync(row.localPath)) continue;
    scopedIndex[contentId] = row;
    changed = true;
  }
  if (changed) writeIndex(userDataPath, scoped, scopedIndex);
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
  const { role, accountId } = splitStorageScope(scope);
  if (accountId) migrateLegacyOfflineToScoped(userDataPath, role, accountId);

  const lookupScopes = scopesForLookup(userDataPath, scope);
  for (const lookupScope of lookupScopes) {
    recoverOrphanedFiles(userDataPath, lookupScope);
  }

  const merged = {};
  const sourceByContentId = new Map();

  for (const lookupScope of lookupScopes) {
    const part = readIndex(userDataPath, lookupScope);
    for (const [contentId, row] of Object.entries(part)) {
      if (!row?.localPath || merged[contentId]) continue;
      merged[contentId] = row;
      sourceByContentId.set(contentId, lookupScope);
    }
  }

  const valid = [];
  const pruneByScope = new Map();

  for (const [contentId, row] of Object.entries(merged)) {
    const sourceScope = sourceByContentId.get(contentId) || scope;
    if (!row?.localPath || !fs.existsSync(row.localPath)) {
      const index = pruneByScope.get(sourceScope) ?? readIndex(userDataPath, sourceScope);
      delete index[contentId];
      pruneByScope.set(sourceScope, index);
      continue;
    }
    valid.push(row);
    if (accountId && sourceScope === role) {
      const scoped = `${role}:${accountId}`;
      const scopedIndex = pruneByScope.get(scoped) ?? readIndex(userDataPath, scoped);
      if (!scopedIndex[contentId]) {
        scopedIndex[contentId] = row;
        pruneByScope.set(scoped, scopedIndex);
      }
    }
  }

  for (const [pruneScope, index] of pruneByScope) {
    writeIndex(userDataPath, pruneScope, index);
  }

  return valid.sort((a, b) => String(b.downloadedAt).localeCompare(String(a.downloadedAt)));
}

function getOffline(userDataPath, scope, contentId) {
  const { role, accountId } = splitStorageScope(scope);
  if (accountId) migrateLegacyOfflineToScoped(userDataPath, role, accountId);

  const id = String(contentId);
  for (const lookupScope of scopesForLookup(userDataPath, scope)) {
    recoverOrphanedFiles(userDataPath, lookupScope);
    const index = readIndex(userDataPath, lookupScope);
    const row = index[id];
    if (!row?.localPath || !fs.existsSync(row.localPath)) continue;

    if (accountId && lookupScope === role) {
      const scoped = `${role}:${accountId}`;
      const scopedIndex = readIndex(userDataPath, scoped);
      if (!scopedIndex[id]) {
        scopedIndex[id] = row;
        writeIndex(userDataPath, scoped, scopedIndex);
      }
    }
    return row;
  }
  return null;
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
  const id = String(contentId);
  for (const lookupScope of scopesForLookup(userDataPath, scope)) {
    const key = activeKey(lookupScope, id);
    const active = activeDownloads.get(key);
    if (!active) continue;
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
  return false;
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
  for (const lookupScope of scopesForLookup(userDataPath, scope)) {
    const index = readIndex(userDataPath, lookupScope);
    const row = index[id];
    if (!row) continue;
    if (row?.localPath && fs.existsSync(row.localPath)) {
      try {
        fs.unlinkSync(row.localPath);
      } catch {
        /* ignore */
      }
    }
    delete index[id];
    writeIndex(userDataPath, lookupScope, index);
    return true;
  }
  return false;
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
