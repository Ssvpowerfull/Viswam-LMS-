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
  /** Exact account scope that owns this device-local file. */
  ownerScope?: OttOfflineStorageScope;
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
  return String(a) === String(b);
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

function requireAccountScope(scope: OttOfflineStorageScope): boolean {
  return Boolean(splitStorageScope(scope).accountId);
}

function safeScopeKey(scope: OttOfflineStorageScope): string {
  return String(scope).replace(/[^a-zA-Z0-9:_-]/g, '_');
}

/** Legacy/polluted index rows are visible only when their file name proves exact ownership. */
function rowBelongsToScope(row: OfflineOttFile, scope: OttOfflineStorageScope): boolean {
  if (!requireAccountScope(scope)) return false;
  if (row.ownerScope) return String(row.ownerScope) === String(scope);
  const fileName = String(row.localUri || '').split(/[\\/]/).pop() || '';
  return fileName.startsWith(`${safeScopeKey(scope)}_`);
}

function downloadJobKey(scope: OttOfflineStorageScope, contentId: string): string {
  return `${scope}::${contentId}`;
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
  if (!requireAccountScope(scope)) return null;
  const index = await readIndex(scope);
  const row = index[contentId];
  if (!row?.localUri || !rowBelongsToScope(row, scope)) return null;
  const info = await FileSystem.getInfoAsync(row.localUri);
  return info.exists ? row : null;
}

export async function listOfflineFiles(
  scope: OttOfflineStorageScope = 'student',
): Promise<OfflineOttFile[]> {
  if (!requireAccountScope(scope)) return [];
  const index = await readIndex(scope);
  const valid: OfflineOttFile[] = [];
  let changed = false;
  for (const [contentId, row] of Object.entries(index)) {
    if (!row?.localUri || !rowBelongsToScope(row, scope)) {
      // Remove only the bad index reference. The physical file may belong to another account.
      delete index[contentId];
      changed = true;
      continue;
    }
    const info = await FileSystem.getInfoAsync(row.localUri);
    if (info.exists) {
      valid.push(row);
    } else {
      delete index[contentId];
      changed = true;
    }
  }
  if (changed) await writeIndex(index, scope);
  return valid.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
}

/** Cancel only this account's in-progress OTT download. */
export async function cancelOttDownload(
  contentId: string,
  scope: OttOfflineStorageScope,
): Promise<void> {
  const key = downloadJobKey(scope, contentId);
  const entry = activeDownloadEntries.get(key);
  const resumable = activeDownloadResumables.get(key) || entry?.resumable;
  const title = entry?.title || 'Video';
  const last = entry?.lastProgress || { percent: 0, bytesWritten: 0, bytesExpected: 0 };
  activeDownloadResumables.delete(key);
  activeDownloadEntries.delete(key);
  await removePendingDownload(contentId, scope);
  if (entry) {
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
  map[downloadJobKey(pending.scope, pending.contentId)] = pending;
  await writePendingDownloads(map);
}

async function removePendingDownload(
  contentId: string,
  scope: OttOfflineStorageScope,
): Promise<void> {
  const map = await readPendingDownloads();
  const key = downloadJobKey(scope, contentId);
  if (!map[key]) return;
  delete map[key];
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
    ownerScope: scope,
    sourceUrl,
    classNumber: meta?.classNumber?.trim() || undefined,
    subjectName: meta?.subjectName?.trim() || undefined,
    productCode: meta?.productCode?.trim() || undefined,
  };

  const index = await readIndex(scope);
  index[contentId] = row;
  await writeIndex(index, scope);
  await removePendingDownload(contentId, scope);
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
  const key = downloadJobKey(scope, contentId);
  activeDownloadResumables.set(key, resumable);
  activeDownloadEntries.set(key, entry);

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
        const pending = (await readPendingDownloads())[key];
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
      activeDownloadResumables.delete(key);
      activeDownloadEntries.delete(key);
      return file;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const softInterrupt =
        /interrupt|network|abort|timed out|timeout|paused|background|socket|connection/i.test(
          message,
        ) || AppState.currentState !== 'active';

      if (!softInterrupt || attempts >= 12) {
        activeDownloadResumables.delete(key);
        activeDownloadEntries.delete(key);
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

  activeDownloadResumables.delete(key);
  activeDownloadEntries.delete(key);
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
export async function resumeParkedOttDownloads(
  scope?: OttOfflineStorageScope,
): Promise<void> {
  ensureOttDownloadLifecycle();
  if (!scope || !requireAccountScope(scope)) return;
  const pending = await readPendingDownloads();
  const jobKeys = Object.keys(pending);
  if (!jobKeys.length) return;

  for (const storedKey of jobKeys) {
    const job = pending[storedKey];
    if (!job) continue;
    if (!requireAccountScope(job.scope)) continue;
    if (String(job.scope) !== String(scope)) continue;
    const key = downloadJobKey(job.scope, job.contentId);
    if (storedKey !== key) {
      delete pending[storedKey];
      pending[key] = job;
      await writePendingDownloads(pending);
    }
    if (activeDownloadEntries.has(key)) continue;
    const { contentId } = job;

    const existing = await getOfflineFile(contentId, job.scope);
    if (existing) {
      await removePendingDownload(contentId, job.scope);
      continue;
    }

    const onProgress = (next: OttDownloadProgress) => {
      const live = activeDownloadEntries.get(key);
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
  if (!requireAccountScope(scope)) {
    throw new Error('Your account is still loading. Please try the download again.');
  }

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
  const scopeKey = safeScopeKey(scope);
  const dest = `${dir}${scopeKey}_${safeId}.mp4`;
  const jobKey = downloadJobKey(scope, contentId);

  const existing = await getOfflineFile(contentId, scope);
  if (existing) return existing;

  if (activeDownloadEntries.has(jobKey)) {
    throw new Error('This video is already downloading');
  }

  const token = await getToken();
  const proxyHasToken = trimmed.includes('token=');
  const headers: Record<string, string> =
    token && !proxyHasToken ? { Authorization: `Bearer ${token}` } : {};

  const pendingMap = await readPendingDownloads();
  const parked = pendingMap[jobKey];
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
    const live = activeDownloadEntries.get(jobKey);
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
  if (!requireAccountScope(scope)) return false;
  const index = await readIndex(scope);
  const row = index[contentId];
  if (!row) return false;
  if (row.localUri && rowBelongsToScope(row, scope)) {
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
  await writeIndex(index, scope);
  emitOttOfflineIndexChanged(scope);
  return true;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
