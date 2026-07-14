import * as FileSystem from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { getToken } from '@/src/lib/api';

const LEGACY_INDEX_KEYS = {
  student: 'viswam_ott_offline_index_v1',
  admin: 'viswam_ott_offline_admin_v1',
  teacher: 'viswam_ott_offline_teacher_v1',
} as const;

export type OttOfflineScope = keyof typeof LEGACY_INDEX_KEYS;

export type OttOfflineStorageScope = OttOfflineScope | `${OttOfflineScope}:${string}`;

function indexKey(scope: OttOfflineStorageScope = 'student') {
  if (scope.includes(':')) return `viswam_ott_offline_${scope}`;
  return LEGACY_INDEX_KEYS[scope];
}

export type OfflineOttFile = {
  contentId: string;
  localUri: string;
  title: string;
  bytes: number;
  downloadedAt: string;
  /** Original download URL — used for Chromecast when still reachable on Wi‑Fi. */
  sourceUrl?: string;
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
};

export type OfflineDownloadMeta = {
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
};

type Index = Record<string, OfflineOttFile>;

const activeDownloadResumables = new Map<string, FileSystem.DownloadResumable>();

function splitStorageScope(scope: OttOfflineStorageScope): {
  role: OttOfflineScope;
  accountId: string | null;
} {
  const raw = String(scope);
  const colon = raw.indexOf(':');
  if (colon === -1) return { role: raw as OttOfflineScope, accountId: null };
  const accountId = raw.slice(colon + 1).trim();
  return { role: raw.slice(0, colon) as OttOfflineScope, accountId: accountId || null };
}

function scopesForLookup(scope: OttOfflineStorageScope): OttOfflineStorageScope[] {
  const { role, accountId } = splitStorageScope(scope);
  if (accountId) return [`${role}:${accountId}`, role];
  return [role];
}

/** Move role-only downloads into the signed-in account index (same files on disk). */
async function migrateLegacyOfflineToScoped(
  role: OttOfflineScope,
  accountId: string,
): Promise<void> {
  const scoped: OttOfflineStorageScope = `${role}:${accountId}`;
  const legacyIndex = await readIndex(role);
  if (!Object.keys(legacyIndex).length) return;

  const scopedIndex = await readIndex(scoped);
  let changed = false;
  for (const [contentId, row] of Object.entries(legacyIndex)) {
    if (!row?.localUri || scopedIndex[contentId]) continue;
    const info = await FileSystem.getInfoAsync(row.localUri);
    if (!info.exists) continue;
    scopedIndex[contentId] = row;
    changed = true;
  }
  if (changed) await writeIndex(scopedIndex, scoped);
}

async function readIndex(scope: OttOfflineStorageScope = 'student'): Promise<Index> {
  const raw = await AsyncStorage.getItem(indexKey(scope));
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Index;
  } catch {
    return {};
  }
}

async function writeIndex(index: Index, scope: OttOfflineStorageScope = 'student') {
  await AsyncStorage.setItem(indexKey(scope), JSON.stringify(index));
}

function ottDir(): string {
  const base = FileSystem.documentDirectory;
  if (!base) {
    throw new Error('Device storage is not available — offline downloads require persistent app storage');
  }
  return `${base}viswam-ott-offline/`;
}

export async function ensureOttOfflineDir(): Promise<string> {
  const dir = ottDir();
  const info = await FileSystem.getInfoAsync(dir);
  if (!info.exists) {
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
  }
  return dir;
}

export async function getOfflineFile(
  contentId: string,
  scope: OttOfflineStorageScope = 'student',
): Promise<OfflineOttFile | null> {
  const { role, accountId } = splitStorageScope(scope);
  if (accountId) await migrateLegacyOfflineToScoped(role, accountId);

  for (const lookupScope of scopesForLookup(scope)) {
    const index = await readIndex(lookupScope);
    const row = index[contentId];
    if (!row?.localUri) continue;
    const info = await FileSystem.getInfoAsync(row.localUri);
    if (!info.exists) continue;

    if (accountId && lookupScope === role) {
      const scoped: OttOfflineStorageScope = `${role}:${accountId}`;
      const scopedIndex = await readIndex(scoped);
      if (!scopedIndex[contentId]) {
        scopedIndex[contentId] = row;
        await writeIndex(scopedIndex, scoped);
      }
    }
    return row;
  }
  return null;
}

export async function listOfflineFiles(
  scope: OttOfflineStorageScope = 'student',
): Promise<OfflineOttFile[]> {
  const { role, accountId } = splitStorageScope(scope);
  if (accountId) await migrateLegacyOfflineToScoped(role, accountId);

  const merged: Index = {};
  const sourceByContentId = new Map<string, OttOfflineStorageScope>();

  for (const lookupScope of scopesForLookup(scope)) {
    const part = await readIndex(lookupScope);
    for (const [contentId, row] of Object.entries(part)) {
      if (!row?.localUri || merged[contentId]) continue;
      merged[contentId] = row;
      sourceByContentId.set(contentId, lookupScope);
    }
  }

  const valid: OfflineOttFile[] = [];
  const pruneByScope = new Map<OttOfflineStorageScope, Index>();

  for (const [contentId, row] of Object.entries(merged)) {
    const sourceScope = sourceByContentId.get(contentId) || scope;
    if (!row?.localUri) {
      const index = pruneByScope.get(sourceScope) ?? (await readIndex(sourceScope));
      delete index[contentId];
      pruneByScope.set(sourceScope, index);
      continue;
    }
    const info = await FileSystem.getInfoAsync(row.localUri);
    if (info.exists) {
      valid.push(row);
      if (accountId && sourceScope === role) {
        const scoped: OttOfflineStorageScope = `${role}:${accountId}`;
        const scopedIndex = pruneByScope.get(scoped) ?? (await readIndex(scoped));
        if (!scopedIndex[contentId]) {
          scopedIndex[contentId] = row;
          pruneByScope.set(scoped, scopedIndex);
        }
      }
    } else {
      const index = pruneByScope.get(sourceScope) ?? (await readIndex(sourceScope));
      delete index[contentId];
      pruneByScope.set(sourceScope, index);
    }
  }

  for (const [pruneScope, index] of pruneByScope) {
    await writeIndex(index, pruneScope);
  }

  return valid.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
}

export type OttDownloadProgress = {
  percent: number;
  bytesWritten: number;
  bytesExpected: number;
};

/** Cancel an in-progress OTT download and remove partial file. */
export async function cancelOttDownload(contentId: string): Promise<void> {
  const resumable = activeDownloadResumables.get(contentId);
  if (!resumable) return;
  activeDownloadResumables.delete(contentId);
  try {
    const cancel = (resumable as FileSystem.DownloadResumable & { cancelAsync?: () => Promise<void> })
      .cancelAsync;
    if (typeof cancel === 'function') {
      await cancel.call(resumable);
      return;
    }
    await resumable.pauseAsync();
  } catch {
    /* best effort */
  }
}

/** Save remote URL to app storage — use absolute http(s) URLs (often LMS content-download proxy). */
export async function downloadOttToDevice(
  contentId: string,
  remoteUrl: string,
  title: string,
  scope: OttOfflineStorageScope = 'student',
  onProgress?: (progress: OttDownloadProgress) => void,
  meta?: OfflineDownloadMeta,
): Promise<OfflineOttFile> {
  const trimmed = remoteUrl?.trim();
  if (!trimmed) {
    throw new Error('Invalid download URL — video may need to be re-uploaded in OTT Studio');
  }
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    throw new Error(
      'Invalid download URL — video file is not reachable. Try again after re-uploading in OTT Studio.',
    );
  }

  const base = FileSystem.documentDirectory || FileSystem.cacheDirectory;
  if (!base) {
    throw new Error('Device storage is not available');
  }

  const dir = await ensureOttOfflineDir();
  const safeId = contentId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const scopeKey = String(scope).replace(/[^a-zA-Z0-9:_-]/g, '_');
  const dest = `${dir}${scopeKey}_${safeId}.mp4`;

  const existing = await getOfflineFile(contentId, scope);
  if (existing) return existing;

  const token = await getToken();
  const proxyHasToken = trimmed.includes('token=');
  const headers = token && !proxyHasToken ? { Authorization: `Bearer ${token}` } : {};

  onProgress?.({ percent: 0, bytesWritten: 0, bytesExpected: 0 });

  const downloadResumable = FileSystem.createDownloadResumable(
    trimmed,
    dest,
    { headers },
    (progress) => {
      const bytesWritten = progress.totalBytesWritten;
      const bytesExpected = progress.totalBytesExpectedToWrite;
      const percent =
        bytesExpected > 0
          ? Math.min(100, Math.round((bytesWritten / bytesExpected) * 100))
          : bytesWritten > 0
            ? 1
            : 0;
      onProgress?.({ percent, bytesWritten, bytesExpected });
    },
  );

  activeDownloadResumables.set(contentId, downloadResumable);
  let result: FileSystem.FileSystemDownloadResult | undefined;
  try {
    result = await downloadResumable.downloadAsync();
  } finally {
    activeDownloadResumables.delete(contentId);
  }
  if (!result) {
    throw new Error('Download was interrupted');
  }

  if (result.status < 200 || result.status >= 300) {
    if (result.status === 401) {
      throw new Error('Session expired — please log in again and retry the download.');
    }
    if (result.status === 404) {
      throw new Error(
        'Video file is missing on the server. Ask your admin to re-upload it in OTT Studio.',
      );
    }
    throw new Error(`Download failed (HTTP ${result.status})`);
  }

  const info = await FileSystem.getInfoAsync(result.uri);
  const bytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
  onProgress?.({ percent: 100, bytesWritten: bytes, bytesExpected: bytes });
  if (!bytes) {
    throw new Error('Downloaded file is empty — check network or storage permissions');
  }

  const row: OfflineOttFile = {
    contentId,
    localUri: result.uri,
    title,
    bytes,
    downloadedAt: new Date().toISOString(),
    sourceUrl: trimmed,
    classNumber: meta?.classNumber?.trim() || undefined,
    subjectName: meta?.subjectName?.trim() || undefined,
    productCode: meta?.productCode?.trim() || undefined,
  };

  const index = await readIndex(scope);
  index[contentId] = row;
  await writeIndex(index, scope);
  return row;
}

/** Normalize local path for expo-av on Android (file:// prefix). */
export function toPlaybackUri(localUri: string | null | undefined): string {
  const trimmed = String(localUri || '').trim();
  if (!trimmed) return trimmed;
  if (trimmed.startsWith('file://')) return trimmed;
  if (trimmed.startsWith('/')) return `file://${trimmed}`;
  return trimmed;
}

export async function removeOfflineOtt(
  contentId: string,
  scope: OttOfflineStorageScope = 'student',
): Promise<boolean> {
  for (const lookupScope of scopesForLookup(scope)) {
    const index = await readIndex(lookupScope);
    const row = index[contentId];
    if (!row) continue;
    if (row.localUri) {
      try {
        const info = await FileSystem.getInfoAsync(row.localUri);
        if (info.exists) {
          await FileSystem.deleteAsync(row.localUri, { idempotent: true });
        }
      } catch {
        /* ignore */
      }
    }
    delete index[contentId];
    await writeIndex(index, lookupScope);
    return true;
  }
  return false;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
