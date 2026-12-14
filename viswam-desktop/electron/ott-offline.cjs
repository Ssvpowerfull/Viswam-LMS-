const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

function safeScopeSegment(scope) {
  return String(scope || 'teacher').replace(/[^a-zA-Z0-9_-]/g, '_');
}

function normalizePath(filePath) {
  if (!filePath) return '';
  try {
    return path.normalize(String(filePath));
  } catch {
    return String(filePath);
  }
}

function pathExists(filePath) {
  const normalized = normalizePath(filePath);
  if (!normalized) return false;
  try {
    return fs.existsSync(normalized);
  } catch {
    return false;
  }
}

function samePath(a, b) {
  return normalizePath(a) === normalizePath(b);
}

function splitStorageScope(scope) {
  const raw = String(scope || 'teacher');
  const colon = raw.indexOf(':');
  if (colon === -1) return { role: raw, accountId: null };
  const accountId = raw.slice(colon + 1).trim();
  return { role: raw.slice(0, colon), accountId: accountId || null };
}

/** True when the file lives in this account's offline folder (not another login's). */
function rowOwnedByScope(userDataPath, scope, localPath) {
  const ownedDir = normalizePath(scopeDir(userDataPath, scope)).toLowerCase();
  const filePath = normalizePath(localPath).toLowerCase();
  if (!ownedDir || !filePath) return false;
  const prefix = ownedDir.endsWith(path.sep) ? ownedDir : `${ownedDir}${path.sep}`;
  return filePath.startsWith(prefix);
}

/** Scopes to read for a list/get. Account scopes never include other users. */
function scopesForLookup(_userDataPath, scope) {
  const { role, accountId } = splitStorageScope(scope);
  if (accountId) return [`${role}:${accountId}`];
  return [role];
}

function isActiveDownloadPath(localPath) {
  const target = normalizePath(localPath);
  if (!target) return false;
  for (const active of activeDownloads.values()) {
    if (active?.destPath && samePath(active.destPath, target)) return true;
  }
  return false;
}

function recoverOrphanedFiles(userDataPath, scope) {
  const dir = scopeDir(userDataPath, scope);
  const index = readIndex(userDataPath, scope);
  let changed = false;

  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith('.mp4')) continue;
    const localPath = path.join(dir, file);
    // Mid-download files are written before the index row exists — never label them
    // as "Recovered download" or the Downloads banner shows that placeholder title.
    if (isActiveDownloadPath(localPath)) continue;

    const known = Object.values(index).some((row) => samePath(row?.localPath, localPath));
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

    const previousTitle = String(index[contentId]?.title || '').trim();
    index[contentId] = {
      contentId,
      localPath,
      title:
        previousTitle && previousTitle !== 'Recovered download' ? previousTitle : 'Video',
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

/**
 * One-time: move shared legacy role downloads into this account folder, then clear
 * the legacy index so later logins on the same PC do not inherit them.
 */
function migrateLegacyOfflineToScoped(userDataPath, role, accountId) {
  const scoped = `${role}:${accountId}`;
  const legacyIndex = readIndex(userDataPath, role);
  const legacyIds = Object.keys(legacyIndex);
  if (!legacyIds.length) return;

  const scopedIndex = readIndex(userDataPath, scoped);
  const scopedFolder = scopeDir(userDataPath, scoped);
  let changed = false;

  for (const [contentId, row] of Object.entries(legacyIndex)) {
    if (!row?.localPath || !pathExists(row.localPath)) continue;
    if (scopedIndex[contentId] && pathExists(scopedIndex[contentId].localPath)) continue;

    let localPath = normalizePath(row.localPath);
    const destPath = path.join(scopedFolder, path.basename(localPath));
    if (!samePath(localPath, destPath)) {
      try {
        if (!pathExists(destPath)) {
          fs.renameSync(localPath, destPath);
          localPath = destPath;
        } else {
          try {
            fs.unlinkSync(localPath);
          } catch {
            /* keep dest */
          }
          localPath = destPath;
        }
      } catch {
        /* keep original path if move fails */
      }
    }

    scopedIndex[contentId] = { ...row, localPath };
    changed = true;
  }

  if (changed) writeIndex(userDataPath, scoped, scopedIndex);
  // Clear shared legacy bucket so other accounts never see these downloads.
  writeIndex(userDataPath, role, {});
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

function findRowInIndex(index, contentId) {
  const id = String(contentId);
  if (index[id]?.localPath) return index[id];
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (safeId !== id && index[safeId]?.localPath) return index[safeId];
  for (const row of Object.values(index)) {
    if (!row?.localPath) continue;
    const base = path.basename(row.localPath, path.extname(row.localPath));
    if (base === safeId || base === id) return row;
  }
  return null;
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
    if (!row?.localPath || !pathExists(row.localPath)) {
      const index = pruneByScope.get(sourceScope) ?? readIndex(userDataPath, sourceScope);
      delete index[contentId];
      pruneByScope.set(sourceScope, index);
      continue;
    }
    // Mid-download files must not appear as playable offline.
    if (isActiveDownloadPath(row.localPath)) continue;
    // Drop stale index rows that point at another account's files (legacy merge leak).
    if (accountId && !rowOwnedByScope(userDataPath, `${role}:${accountId}`, row.localPath)) {
      const index = pruneByScope.get(sourceScope) ?? readIndex(userDataPath, sourceScope);
      delete index[contentId];
      pruneByScope.set(sourceScope, index);
      continue;
    }
    valid.push(row);
  }

  for (const [pruneScope, index] of pruneByScope) {
    writeIndex(userDataPath, pruneScope, index);
  }

  return valid.sort((a, b) => String(b.downloadedAt).localeCompare(String(a.downloadedAt)));
}

function getOfflineWithScope(userDataPath, scope, contentId) {
  const { role, accountId } = splitStorageScope(scope);
  if (accountId) migrateLegacyOfflineToScoped(userDataPath, role, accountId);

  const id = String(contentId);
  for (const lookupScope of scopesForLookup(userDataPath, scope)) {
    recoverOrphanedFiles(userDataPath, lookupScope);
    const index = readIndex(userDataPath, lookupScope);
    const row = findRowInIndex(index, id);
    if (!row?.localPath || !pathExists(row.localPath)) continue;
    if (isActiveDownloadPath(row.localPath)) continue;
    if (accountId && !rowOwnedByScope(userDataPath, `${role}:${accountId}`, row.localPath)) {
      continue;
    }
    return { row, scope: lookupScope };
  }
  return null;
}

function getOffline(userDataPath, scope, contentId) {
  return getOfflineWithScope(userDataPath, scope, contentId)?.row ?? null;
}

/** Lookup within one storage scope only — never scan other accounts. */
function getOfflineByContentId(userDataPath, contentId, preferredScope) {
  const id = String(contentId || '').trim();
  if (!id) return null;

  if (preferredScope) {
    return getOfflineWithScope(userDataPath, preferredScope, id);
  }

  const base = path.join(userDataPath, 'ott-offline');
  if (!fs.existsSync(base)) return null;

  for (const entry of fs.readdirSync(base, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue;
    const folder = entry.name;
    let scope = folder;
    const roleMatch = /^(admin|teacher|student)(?:_(.+))?$/.exec(folder);
    if (roleMatch) {
      scope = roleMatch[2] ? `${roleMatch[1]}:${roleMatch[2]}` : roleMatch[1];
    }
    const found = getOfflineWithScope(userDataPath, scope, id);
    if (found?.row?.localPath && pathExists(found.row.localPath)) return found;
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
      return new URL(raw, apiBaseUrl).href;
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

let apiBaseUrl = require('./api-target.cjs').PRODUCTION_API_URL;

function setApiBaseUrl(url) {
  const raw = String(url || '').trim().replace(/\/$/, '');
  if (raw) apiBaseUrl = raw;
}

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
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () => {
            let detail = `Download failed (HTTP ${res.statusCode})`;
            try {
              const body = Buffer.concat(chunks).toString('utf8');
              const json = JSON.parse(body);
              if (json?.message) detail = String(json.message);
            } catch {
              /* ignore parse errors */
            }
            reject(new Error(detail));
          });
          res.on('error', reject);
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
  const resolvedTitle = String(title || '').trim() || 'Video';
  const existing = getOffline(userDataPath, scope, id);
  if (
    existing?.localPath &&
    pathExists(existing.localPath) &&
    existing.bytes > 0 &&
    !isActiveDownloadPath(existing.localPath)
  ) {
    const existingTitle = String(existing.title || '').trim();
    const isPlaceholder =
      !existingTitle ||
      existingTitle === 'Recovered download' ||
      existingTitle === 'Video';
    // Incomplete recovered orphans often use placeholder titles — re-download those.
    if (!isPlaceholder) {
      return existing;
    }
  }

  const dir = scopeDir(userDataPath, scope);
  const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '_');
  const destPath = path.join(dir, `${safeId}.mp4`);

  const headers = {};
  if (authToken && !remoteUrl.includes('token=')) {
    headers.Authorization = `Bearer ${authToken}`;
  }

  const trackKey = activeKey(scope, id);
  const reportProgress = onProgress
    ? (progress) => onProgress({ ...progress, title: resolvedTitle })
    : undefined;

  let bytes;
  try {
    bytes = await downloadRemote(remoteUrl, destPath, headers, reportProgress, trackKey);
  } finally {
    activeDownloads.delete(trackKey);
  }

  const row = {
    contentId: id,
    localPath: destPath,
    title: resolvedTitle,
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
    const row = findRowInIndex(index, id);
    if (!row) continue;
    const key = Object.keys(index).find((k) => index[k] === row) || id;
    if (row?.localPath && pathExists(row.localPath)) {
      try {
        fs.unlinkSync(normalizePath(row.localPath));
      } catch {
        /* ignore */
      }
    }
    delete index[key];
    writeIndex(userDataPath, lookupScope, index);
    return true;
  }
  return false;
}

module.exports = {
  setApiBaseUrl,
  listOffline,
  getOffline,
  getOfflineWithScope,
  getOfflineByContentId,
  downloadToDevice,
  cancelDownload,
  deleteOffline,
  getStorageStats(userDataPath, scope) {
    const rows = listOffline(userDataPath, scope);
    const bytes = rows.reduce((sum, row) => sum + (Number(row.bytes) || 0), 0);
    return { count: rows.length, bytes };
  },
};
