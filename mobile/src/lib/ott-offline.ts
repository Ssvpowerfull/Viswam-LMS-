import * as FileSystem from 'expo-file-system/legacy';
import {
  FileSystemSessionType,
  type DownloadOptions,
  type DownloadPauseState,
} from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, type AppStateStatus, Platform } from 'react-native';
import { getToken } from '@/src/lib/api';

const LEGACY_INDEX_KEYS = {
  student: 'viswam_ott_offline_index_v1',
  admin: 'viswam_ott_offline_admin_v1',
  teacher: 'viswam_ott_offline_teacher_v1',
} as const;

/** In-flight downloads parked when the screen turns off / app backgrounds. */
const PENDING_DOWNLOADS_KEY = 'viswam_ott_pending_downloads_v1';

export type OttOfflineScope = keyof typeof LEGACY_INDEX_KEYS;

export type OttOfflineStorageScope = OttOfflineScope | `${OttOfflineScope}:${string}`;

function indexKey(scope: OttOfflineStorageScope = 'student') {
  if (scope.includes(':')) return `viswam_ott_offline_${scope}`;
  return LEGACY_INDEX_KEYS[scope as OttOfflineScope];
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

export type OttDownloadProgress = {
  percent: number;
  bytesWritten: number;
  bytesExpected: number;
};

type PendingOttDownload = {
  contentId: string;
  scope: OttOfflineStorageScope;
  title: string;
  url: string;
  fileUri: string;
  headers: Record<string, string>;
  resumeData?: string;
  meta?: OfflineDownloadMeta;
  percent?: number;
  bytesWritten?: number;
  bytesExpected?: number;
};

type ActiveDownloadEntry = {
  contentId: string;
  scope: OttOfflineStorageScope;
  title: string;
  meta?: OfflineDownloadMeta;
  resumable: FileSystem.DownloadResumable;
  onProgress?: (progress: OttDownloadProgress) => void;
  lastProgress: OttDownloadProgress;
  resolve: (file: OfflineOttFile) => void;
  reject: (err: Error) => void;
};

export type OttActiveDownloadSnapshot = {
  contentId: string;
  scope: OttOfflineStorageScope;
  title: string;
  percent: number;
  bytesWritten: number;
  bytesExpected: number;
};

export type OttDownloadProgressEvent = OttActiveDownloadSnapshot & {
  status: 'progress' | 'done' | 'cancelled' | 'error';
};

type ProgressListener = (event: OttDownloadProgressEvent) => void;
type IndexListener = (scope: OttOfflineStorageScope) => void;

const activeDownloadResumables = new Map<string, FileSystem.DownloadResumable>();
const activeDownloadEntries = new Map<string, ActiveDownloadEntry>();
const progressListeners = new Set<ProgressListener>();
const indexListeners = new Set<IndexListener>();
let downloadLifecycleInstalled = false;
let parkingDownloads = false;

function emitOttDownloadProgress(event: OttDownloadProgressEvent) {
  for (const listener of progressListeners) {
    try {
      listener(event);
    } catch {
      /* ignore subscriber errors */
    }
  }
}

function emitOttOfflineIndexChanged(scope: OttOfflineStorageScope) {
  for (const listener of indexListeners) {
    try {
      listener(scope);
    } catch {
      /* ignore subscriber errors */
    }
  }
}

/** Live progress for in-flight saves — Downloads tab + browse screens subscribe here. */
export function subscribeOttDownloadProgress(listener: ProgressListener): () => void {
  progressListeners.add(listener);
  return () => {
    progressListeners.delete(listener);
  };
}

/** Fired after a file is indexed or removed so Downloads can refresh without remounting. */
export function subscribeOttOfflineIndexChanged(listener: IndexListener): () => void {
  indexListeners.add(listener);
  return () => {
    indexListeners.delete(listener);
  };
}

function scopesOverlap(a: OttOfflineStorageScope, b: OttOfflineStorageScope): boolean {
  const left = splitStorageScope(a);
  const right = splitStorageScope(b);
  if (left.role !== right.role) return false;
  if (!left.accountId || !right.accountId) return true;
  return left.accountId === right.accountId;
}

/** Snapshot of downloads currently transferring (optionally filtered by offline scope). */
export function listActiveOttDownloads(
  scope?: OttOfflineStorageScope,
): OttActiveDownloadSnapshot[] {
  const rows: OttActiveDownloadSnapshot[] = [];
  for (const entry of activeDownloadEntries.values()) {
    if (scope && !scopesOverlap(entry.scope, scope)) continue;
    const p = entry.lastProgress;
    rows.push({
      contentId: entry.contentId,
      scope: entry.scope,
      title: entry.title,
      percent: p.percent,
      bytesWritten: p.bytesWritten,
      bytesExpected: p.bytesExpected,
    });
  }
  return rows;
}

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

/** Include sibling role:account indexes so id/_id/userId mismatches still surface in Downloads. */
async function scopesForList(scope: OttOfflineStorageScope): Promise<OttOfflineStorageScope[]> {
  const { role, accountId } = splitStorageScope(scope);
  const scopes = new Set<OttOfflineStorageScope>(scopesForLookup(scope));
  try {
    const keys = await AsyncStorage.getAllKeys();
    const prefix = `viswam_ott_offline_${role}:`;
    for (const key of keys) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice('viswam_ott_offline_'.length) as OttOfflineStorageScope;
      scopes.add(rest);
    }
  } catch {
    /* ignore */
  }
  if (accountId) scopes.add(`${role}:${accountId}`);
  scopes.add(role);
  return [...scopes];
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
  const lookupScopes = await scopesForList(scope);

  for (const lookupScope of lookupScopes) {
    const part = await readIndex(lookupScope);
    for (const [contentId, row] of Object.entries(part)) {
      if (!row?.localUri || merged[contentId]) continue;
      merged[contentId] = row;
      sourceByContentId.set(contentId, lookupScope);
    }
  }

  const valid: OfflineOttFile[] = [];
  const pruneByScope = new Map<OttOfflineStorageScope, Index>();
  const targetScoped: OttOfflineStorageScope | null = accountId ? `${role}:${accountId}` : null;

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
      // Prefer the signed-in account index so Downloads stays stable across id field variants.
      if (targetScoped && sourceScope !== targetScoped) {
        const scopedIndex = pruneByScope.get(targetScoped) ?? (await readIndex(targetScoped));
        if (!scopedIndex[contentId]) {
          scopedIndex[contentId] = row;
          pruneByScope.set(targetScoped, scopedIndex);
        }
      } else if (accountId && sourceScope === role) {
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

/** Cancel an in-progress OTT download and remove partial file. */
export async function cancelOttDownload(contentId: string): Promise<void> {
  const entry = activeDownloadEntries.get(contentId);
  const resumable = activeDownloadResumables.get(contentId) || entry?.resumable;
  const title = entry?.title || 'Video';
  const scope = entry?.scope;
  const last = entry?.lastProgress || { percent: 0, bytesWritten: 0, bytesExpected: 0 };
  activeDownloadResumables.delete(contentId);
  activeDownloadEntries.delete(contentId);
  await removePendingDownload(contentId);
  if (scope) {
    emitOttDownloadProgress({
      contentId,
      scope,
      title,
      percent: last.percent,
      bytesWritten: last.bytesWritten,
      bytesExpected: last.bytesExpected,
      status: 'cancelled',
    });
  }
  if (!resumable) return;
  try {
    const cancel = (resumable as FileSystem.DownloadResumable & { cancelAsync?: () => Promise<void> })
      .cancelAsync;
    if (typeof cancel === 'function') {
      await cancel.call(resumable);
    } else {
      await resumable.pauseAsync();
    }
  } catch {
    /* best effort */
  }
}

async function readPendingDownloads(): Promise<Record<string, PendingOttDownload>> {
  const raw = await AsyncStorage.getItem(PENDING_DOWNLOADS_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw) as Record<string, PendingOttDownload>;
  } catch {
    return {};
  }
}

async function writePendingDownloads(map: Record<string, PendingOttDownload>): Promise<void> {
  if (!Object.keys(map).length) {
    await AsyncStorage.removeItem(PENDING_DOWNLOADS_KEY);
    return;
  }
  await AsyncStorage.setItem(PENDING_DOWNLOADS_KEY, JSON.stringify(map));
}

async function upsertPendingDownload(pending: PendingOttDownload): Promise<void> {
  const map = await readPendingDownloads();
  map[pending.contentId] = pending;
  await writePendingDownloads(map);
}

async function removePendingDownload(contentId: string): Promise<void> {
  const map = await readPendingDownloads();
  if (!map[contentId]) return;
  delete map[contentId];
  await writePendingDownloads(map);
}

function downloadOptions(headers: Record<string, string>): DownloadOptions {
  return {
    headers,
    // iOS: keep native transfer alive after screen lock / app background.
    // Android: ignored (always background), but set for clarity.
    sessionType: FileSystemSessionType.BACKGROUND,
  };
}

function progressFromNative(
  bytesWritten: number,
  bytesExpected: number,
): OttDownloadProgress {
  const percent =
    bytesExpected > 0
      ? Math.min(100, Math.round((bytesWritten / bytesExpected) * 100))
      : bytesWritten > 0
        ? 1
        : 0;
  return { percent, bytesWritten, bytesExpected };
}

async function finalizeDownloadedFile(
  contentId: string,
  resultUri: string,
  title: string,
  sourceUrl: string,
  scope: OttOfflineStorageScope,
  meta: OfflineDownloadMeta | undefined,
  onProgress?: (progress: OttDownloadProgress) => void,
): Promise<OfflineOttFile> {
  const info = await FileSystem.getInfoAsync(resultUri);
  const bytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
  const done: OttDownloadProgress = { percent: 100, bytesWritten: bytes, bytesExpected: bytes };
  onProgress?.(done);
  if (!bytes) {
    throw new Error('Downloaded file is empty — check network or storage permissions');
  }

  const row: OfflineOttFile = {
    contentId,
    localUri: resultUri,
    title,
    bytes,
    downloadedAt: new Date().toISOString(),
    sourceUrl,
    classNumber: meta?.classNumber?.trim() || undefined,
    subjectName: meta?.subjectName?.trim() || undefined,
    productCode: meta?.productCode?.trim() || undefined,
  };

  const index = await readIndex(scope);
  index[contentId] = row;
  await writeIndex(index, scope);
  await removePendingDownload(contentId);
  emitOttDownloadProgress({
    contentId,
    scope,
    title,
    percent: done.percent,
    bytesWritten: done.bytesWritten,
    bytesExpected: done.bytesExpected,
    status: 'done',
  });
  emitOttOfflineIndexChanged(scope);
  return row;
}

function assertHttpResult(result: FileSystem.FileSystemDownloadResult): void {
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
}

async function parkActiveDownloadsForBackground(): Promise<void> {
  if (parkingDownloads || activeDownloadEntries.size === 0) return;
  parkingDownloads = true;
  try {
    const entries = [...activeDownloadEntries.values()];
    for (const entry of entries) {
      try {
        const pauseState: DownloadPauseState = await entry.resumable.pauseAsync();
        await upsertPendingDownload({
          contentId: entry.contentId,
          scope: entry.scope,
          title: entry.title,
          url: pauseState.url,
          fileUri: pauseState.fileUri,
          headers: (pauseState.options?.headers as Record<string, string>) || {},
          resumeData: pauseState.resumeData,
          meta: entry.meta,
        });
      } catch {
        /* If pause fails, keep pending URL so we can restart on resume. */
        try {
          const savable = entry.resumable.savable();
          await upsertPendingDownload({
            contentId: entry.contentId,
            scope: entry.scope,
            title: entry.title,
            url: savable.url,
            fileUri: savable.fileUri,
            headers: (savable.options?.headers as Record<string, string>) || {},
            resumeData: savable.resumeData,
            meta: entry.meta,
          });
        } catch {
          /* ignore */
        }
      }
    }
  } finally {
    parkingDownloads = false;
  }
}

async function runResumableUntilComplete(
  entry: ActiveDownloadEntry,
  startMode: 'fresh' | 'resume',
): Promise<OfflineOttFile> {
  const { contentId, scope, title, meta, resumable, onProgress } = entry;
  activeDownloadResumables.set(contentId, resumable);
  activeDownloadEntries.set(contentId, entry);

  let mode = startMode;
  let attempts = 0;

  while (attempts < 12) {
    attempts += 1;
    try {
      const result =
        mode === 'resume' ? await resumable.resumeAsync() : await resumable.downloadAsync();

      if (!result) {
        // Cancelled or parked while screen was off — wait for foreground and resume.
        if (AppState.currentState !== 'active') {
          await waitForAppActive();
          mode = 'resume';
          continue;
        }
        const pending = (await readPendingDownloads())[contentId];
        if (pending?.resumeData || pending?.fileUri) {
          mode = 'resume';
          continue;
        }
        throw new Error('Download was interrupted');
      }

      assertHttpResult(result);
      const file = await finalizeDownloadedFile(
        contentId,
        result.uri,
        title,
        resumable.savable().url,
        scope,
        meta,
        onProgress,
      );
      activeDownloadResumables.delete(contentId);
      activeDownloadEntries.delete(contentId);
      return file;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const softInterrupt =
        /interrupt|network|abort|timed out|timeout|paused|background|socket|connection/i.test(
          message,
        ) || AppState.currentState !== 'active';

      if (!softInterrupt || attempts >= 12) {
        activeDownloadResumables.delete(contentId);
        activeDownloadEntries.delete(contentId);
        throw err instanceof Error ? err : new Error(message);
      }

      try {
        const pauseState = await resumable.pauseAsync();
        await upsertPendingDownload({
          contentId,
          scope,
          title,
          url: pauseState.url,
          fileUri: pauseState.fileUri,
          headers: (pauseState.options?.headers as Record<string, string>) || {},
          resumeData: pauseState.resumeData,
          meta,
        });
      } catch {
        /* continue with restart */
      }

      if (AppState.currentState !== 'active') {
        await waitForAppActive();
      } else {
        await new Promise((r) => setTimeout(r, 800));
      }
      mode = 'resume';
    }
  }

  activeDownloadResumables.delete(contentId);
  activeDownloadEntries.delete(contentId);
  throw new Error('Download was interrupted — open the app again to finish saving.');
}

function waitForAppActive(): Promise<void> {
  if (AppState.currentState === 'active') return Promise.resolve();
  return new Promise((resolve) => {
    const sub = AppState.addEventListener('change', (next: AppStateStatus) => {
      if (next === 'active') {
        sub.remove();
        resolve();
      }
    });
  });
}

/**
 * Resume any OTT downloads that were parked when the screen turned off.
 * Safe to call on app start and whenever the app returns to the foreground.
 */
export async function resumeParkedOttDownloads(): Promise<void> {
  ensureOttDownloadLifecycle();
  const pending = await readPendingDownloads();
  const ids = Object.keys(pending);
  if (!ids.length) return;

  for (const contentId of ids) {
    if (activeDownloadEntries.has(contentId)) continue;
    const job = pending[contentId];
    if (!job) continue;

    const existing = await getOfflineFile(contentId, job.scope);
    if (existing) {
      await removePendingDownload(contentId);
      continue;
    }

    const onProgress = (next: OttDownloadProgress) => {
      const live = activeDownloadEntries.get(contentId);
      if (live) live.lastProgress = next;
      emitOttDownloadProgress({
        contentId,
        scope: job.scope,
        title: job.title,
        percent: next.percent,
        bytesWritten: next.bytesWritten,
        bytesExpected: next.bytesExpected,
        status: 'progress',
      });
      void upsertPendingDownload({
        ...job,
        percent: next.percent,
        bytesWritten: next.bytesWritten,
        bytesExpected: next.bytesExpected,
      });
    };

    void (async () => {
      try {
        const resumable = FileSystem.createDownloadResumable(
          job.url,
          job.fileUri,
          downloadOptions(job.headers || {}),
          (progress) => {
            onProgress(
              progressFromNative(progress.totalBytesWritten, progress.totalBytesExpectedToWrite),
            );
          },
          job.resumeData,
        );

        await new Promise<OfflineOttFile>((resolve, reject) => {
          const entry: ActiveDownloadEntry = {
            contentId,
            scope: job.scope,
            title: job.title,
            meta: job.meta,
            resumable,
            onProgress,
            lastProgress: {
              percent: job.percent || 0,
              bytesWritten: job.bytesWritten || 0,
              bytesExpected: job.bytesExpected || 0,
            },
            resolve,
            reject,
          };
          void runResumableUntilComplete(entry, job.resumeData ? 'resume' : 'fresh')
            .then(resolve)
            .catch(reject);
        });
      } catch {
        /* leave pending for a later attempt */
      }
    })();
  }
}

/**
 * Install AppState hooks so downloads survive screen-off:
 * - iOS: BACKGROUND session keeps the native transfer alive; we only resume parked jobs.
 * - Android: pause + persist on background, auto-resume when the app is active again.
 */
export function ensureOttDownloadLifecycle(): void {
  if (downloadLifecycleInstalled || Platform.OS === 'web') return;
  downloadLifecycleInstalled = true;

  AppState.addEventListener('change', (next: AppStateStatus) => {
    if (Platform.OS === 'android' && (next === 'background' || next === 'inactive')) {
      void parkActiveDownloadsForBackground();
      return;
    }
    if (next === 'active') {
      void resumeParkedOttDownloads();
    }
  });

  void resumeParkedOttDownloads();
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
  ensureOttDownloadLifecycle();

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

  if (activeDownloadEntries.has(contentId)) {
    throw new Error('This video is already downloading');
  }

  const token = await getToken();
  const proxyHasToken = trimmed.includes('token=');
  const headers: Record<string, string> =
    token && !proxyHasToken ? { Authorization: `Bearer ${token}` } : {};

  const pendingMap = await readPendingDownloads();
  const parked = pendingMap[contentId];
  const startUrl = parked?.url || trimmed;
  const startDest = parked?.fileUri || dest;
  const startHeaders: Record<string, string> =
    parked?.headers && Object.keys(parked.headers).length ? parked.headers : headers;
  const resumeData = parked?.resumeData;

  const initialProgress: OttDownloadProgress = parked
    ? {
        percent: parked.percent || 0,
        bytesWritten: parked.bytesWritten || 0,
        bytesExpected: parked.bytesExpected || 0,
      }
    : { percent: 0, bytesWritten: 0, bytesExpected: 0 };

  const trackProgress = (next: OttDownloadProgress) => {
    const live = activeDownloadEntries.get(contentId);
    if (live) live.lastProgress = next;
    onProgress?.(next);
    emitOttDownloadProgress({
      contentId,
      scope,
      title,
      percent: next.percent,
      bytesWritten: next.bytesWritten,
      bytesExpected: next.bytesExpected,
      status: 'progress',
    });
  };

  trackProgress(initialProgress);

  await upsertPendingDownload({
    contentId,
    scope,
    title,
    url: startUrl,
    fileUri: startDest,
    headers: startHeaders,
    resumeData,
    meta,
    percent: parked?.percent,
    bytesWritten: parked?.bytesWritten,
    bytesExpected: parked?.bytesExpected,
  });

  const downloadResumable = FileSystem.createDownloadResumable(
    startUrl,
    startDest,
    downloadOptions(startHeaders),
    (progress) => {
      const next = progressFromNative(
        progress.totalBytesWritten,
        progress.totalBytesExpectedToWrite,
      );
      trackProgress(next);
      void upsertPendingDownload({
        contentId,
        scope,
        title,
        url: startUrl,
        fileUri: startDest,
        headers: startHeaders,
        resumeData: downloadResumable.savable().resumeData,
        meta,
        percent: next.percent,
        bytesWritten: next.bytesWritten,
        bytesExpected: next.bytesExpected,
      });
    },
    resumeData,
  );

  return new Promise<OfflineOttFile>((resolve, reject) => {
    const entry: ActiveDownloadEntry = {
      contentId,
      scope,
      title,
      meta,
      resumable: downloadResumable,
      onProgress: trackProgress,
      lastProgress: initialProgress,
      resolve,
      reject,
    };
    void runResumableUntilComplete(entry, resumeData ? 'resume' : 'fresh')
      .then(resolve)
      .catch(async (err) => {
        // Keep pending so the next foreground session can finish it.
        try {
          const savable = downloadResumable.savable();
          await upsertPendingDownload({
            contentId,
            scope,
            title,
            url: savable.url,
            fileUri: savable.fileUri,
            headers: (savable.options?.headers as Record<string, string>) || startHeaders,
            resumeData: savable.resumeData,
            meta,
          });
        } catch {
          /* ignore */
        }
        emitOttDownloadProgress({
          contentId,
          scope,
          title,
          percent: entry.lastProgress.percent,
          bytesWritten: entry.lastProgress.bytesWritten,
          bytesExpected: entry.lastProgress.bytesExpected,
          status: 'error',
        });
        reject(err instanceof Error ? err : new Error(String(err)));
      });
  });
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
    emitOttOfflineIndexChanged(lookupScope);
    return true;
  }
  return false;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
