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
  /** Basename under viswam-ott-offline/ — survives documentDirectory changes after app updates. */
  fileName?: string;
  /** Original download URL - used for Chromecast when still reachable on Wi‑Fi. */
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
/** Job keys the user explicitly cancelled — blocks soft-interrupt auto-resume. */
const userCancelledDownloads = new Set<string>();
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

/** Live progress for in-flight saves - Downloads tab + browse screens subscribe here. */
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

const OTT_OFFLINE_DIR_MARKER = 'viswam-ott-offline/';

function safeScopeKey(scope: OttOfflineStorageScope): string {
  return String(scope).replace(/[^a-zA-Z0-9:_-]/g, '_');
}

function decodePathPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

function fileNameFromUri(uri: string | null | undefined): string {
  const raw = String(uri || '').split(/[\\/]/).pop() || '';
  const noQuery = raw.split('?')[0]?.split('#')[0] || '';
  return decodePathPart(noQuery);
}

function safeContentId(contentId: string): string {
  return String(contentId).replace(/[^a-zA-Z0-9_-]/g, '_');
}

function expectedOfflineFileName(scope: OttOfflineStorageScope, contentId: string): string {
  return `${safeScopeKey(scope)}_${safeContentId(contentId)}.mp4`;
}

function legacyRoleOfflineFileName(role: OttOfflineScope, contentId: string): string {
  return `${role}_${safeContentId(contentId)}.mp4`;
}

function isMp4Name(name: string): boolean {
  return name.toLowerCase().endsWith('.mp4');
}

/** True when a disk filename is clearly owned by a *different* account scope. */
function fileNameOwnedByOtherAccount(fileName: string, scope: OttOfflineStorageScope): boolean {
  const scopedPrefix = `${safeScopeKey(scope)}_`;
  if (fileName.startsWith(scopedPrefix)) return false;
  return /^(student|admin|teacher):[^_/]+_/.test(fileName);
}

/**
 * Rows already stored under this account's index are trusted.
 * Reject only when the on-disk name clearly belongs to a different account scope.
 * Prefer filename proof over a stale ownerScope after app updates.
 */
function rowBelongsToScope(row: OfflineOttFile, scope: OttOfflineStorageScope): boolean {
  if (!requireAccountScope(scope)) return false;

  const fileName = row.fileName || fileNameFromUri(row.localUri);
  const scopedPrefix = `${safeScopeKey(scope)}_`;
  const { role } = splitStorageScope(scope);

  if (fileName) {
    if (fileName.startsWith(scopedPrefix)) return true;
    // Pre-account-scope downloads used `teacher_<id>.mp4` (no colon).
    if (fileName.startsWith(`${role}_`) && !fileName.startsWith(`${role}:`)) return true;
    if (fileNameOwnedByOtherAccount(fileName, scope)) return false;
  }

  if (row.ownerScope) return String(row.ownerScope) === String(scope);
  return true;
}

function downloadJobKey(scope: OttOfflineStorageScope, contentId: string): string {
  return `${scope}::${contentId}`;
}

function isUserCancelledDownload(scope: OttOfflineStorageScope, contentId: string): boolean {
  return userCancelledDownloads.has(downloadJobKey(scope, contentId));
}

function markUserCancelledDownload(scope: OttOfflineStorageScope, contentId: string): void {
  userCancelledDownloads.add(downloadJobKey(scope, contentId));
}

function clearUserCancelledDownload(scope: OttOfflineStorageScope, contentId: string): void {
  userCancelledDownloads.delete(downloadJobKey(scope, contentId));
}

/** True when a downloadOttToDevice rejection is from the user tapping Cancel (not a real failure). */
export function isOttDownloadCancelledError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err || '');
  return /download cancelled|download canceled|cancelled by user|canceled by user/i.test(message);
}

async function uriExists(uri: string): Promise<boolean> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    return Boolean(info.exists);
  } catch {
    return false;
  }
}

async function bytesForUri(uri: string): Promise<number> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && 'size' in info && typeof info.size === 'number') return info.size;
  } catch {
    /* ignore */
  }
  return 0;
}

/** Rewrite a stale absolute path onto the current documentDirectory using the ott folder marker. */
async function remountByOttDirMarker(storedUri: string): Promise<string | null> {
  const variants = [storedUri, decodePathPart(storedUri)];
  for (const candidate of variants) {
    const idx = candidate.indexOf(OTT_OFFLINE_DIR_MARKER);
    if (idx === -1) continue;
    const after = candidate.slice(idx + OTT_OFFLINE_DIR_MARKER.length);
    const fileName = fileNameFromUri(after) || after.replace(/[\\/].*$/, '');
    if (!fileName) continue;
    try {
      const remounted = `${await ensureOttOfflineDir()}${fileName}`;
      if (await uriExists(remounted)) return remounted;
    } catch {
      /* ignore */
    }
  }
  return null;
}

/**
 * Absolute file:// paths under documentDirectory often break after native app updates
 * (Android/iOS install container path changes). Remount by basename under the current ott dir.
 */
async function resolveExistingLocalUri(
  storedUri: string | null | undefined,
  preferredFileName?: string | null,
): Promise<string | null> {
  const trimmed = String(storedUri || '').trim();
  if (trimmed && (await uriExists(trimmed))) return trimmed;

  if (trimmed) {
    const byMarker = await remountByOttDirMarker(trimmed);
    if (byMarker) return byMarker;
  }

  const candidates = [preferredFileName, fileNameFromUri(trimmed)]
    .map((name) => String(name || '').trim())
    .filter(Boolean);

  const seen = new Set<string>();
  for (const fileName of candidates) {
    const decoded = decodePathPart(fileName);
    for (const name of [fileName, decoded]) {
      if (!name || seen.has(name)) continue;
      seen.add(name);
      try {
        const remounted = `${await ensureOttOfflineDir()}${name}`;
        if (await uriExists(remounted)) return remounted;
      } catch {
        /* ignore */
      }
    }
  }
  return null;
}

/** Scan the ott folder for a file that belongs to this account and content id. */
async function findOfflineFileOnDisk(
  scope: OttOfflineStorageScope,
  contentId: string,
): Promise<string | null> {
  const { role } = splitStorageScope(scope);
  const safeId = safeContentId(contentId);
  const dir = await ensureOttOfflineDir();
  const preferred = [
    expectedOfflineFileName(scope, contentId),
    legacyRoleOfflineFileName(role, contentId),
  ];

  for (const name of preferred) {
    const uri = `${dir}${name}`;
    if (await uriExists(uri)) return uri;
  }

  let names: string[] = [];
  try {
    names = await FileSystem.readDirectoryAsync(dir);
  } catch {
    return null;
  }

  const scopedPrefix = `${safeScopeKey(scope)}_`;
  const legacyPrefix = `${role}_`;
  const suffix = `_${safeId}.mp4`;

  for (const rawName of names) {
    const name = decodePathPart(rawName);
    if (!isMp4Name(name)) continue;
    if (fileNameOwnedByOtherAccount(name, scope)) continue;

    const matchesId =
      name === `${safeId}.mp4` ||
      name.endsWith(suffix) ||
      name === expectedOfflineFileName(scope, contentId) ||
      name === legacyRoleOfflineFileName(role, contentId);
    if (!matchesId) continue;

    if (
      name.startsWith(scopedPrefix) ||
      (name.startsWith(legacyPrefix) && !name.startsWith(`${role}:`)) ||
      name === `${safeId}.mp4`
    ) {
      const uri = `${dir}${rawName}`;
      if (await uriExists(uri)) return uri;
    }
  }

  return null;
}

async function resolveRowLocalUri(
  row: OfflineOttFile,
  scope: OttOfflineStorageScope,
): Promise<string | null> {
  const preferred = row.fileName || fileNameFromUri(row.localUri);
  const fromStored = await resolveExistingLocalUri(row.localUri, preferred);
  if (fromStored) return fromStored;

  const { role } = splitStorageScope(scope);
  const names = [
    preferred,
    preferred ? decodePathPart(preferred) : '',
    expectedOfflineFileName(scope, row.contentId),
    legacyRoleOfflineFileName(role, row.contentId),
  ].filter(Boolean) as string[];

  const seen = new Set<string>();
  for (const name of names) {
    if (seen.has(name)) continue;
    seen.add(name);
    try {
      const uri = `${await ensureOttOfflineDir()}${name}`;
      if (await uriExists(uri)) return uri;
    } catch {
      /* ignore */
    }
  }

  return findOfflineFileOnDisk(scope, row.contentId);
}

/** Rewrite pending partial-download paths onto the current documentDirectory. */
async function remountWritableUri(fileUri: string): Promise<string> {
  const existing = await resolveExistingLocalUri(fileUri);
  if (existing) return existing;
  const fileName = fileNameFromUri(fileUri);
  if (!fileName) return fileUri;
  try {
    return `${await ensureOttOfflineDir()}${fileName}`;
  } catch {
    return fileUri;
  }
}

function indexRowFromDiskFile(
  contentId: string,
  localUri: string,
  fileName: string,
  scope: OttOfflineStorageScope,
  bytes: number,
  existing?: OfflineOttFile,
): OfflineOttFile {
  return {
    contentId,
    localUri,
    fileName,
    title: existing?.title || contentId,
    bytes: bytes || existing?.bytes || 0,
    downloadedAt: existing?.downloadedAt || new Date().toISOString(),
    ownerScope: scope,
    sourceUrl: existing?.sourceUrl,
    classNumber: existing?.classNumber,
    subjectName: existing?.subjectName,
    productCode: existing?.productCode,
  };
}

/** Move role-only downloads into the signed-in account index (upgrade from older app builds). */
async function migrateLegacyOfflineToScoped(
  role: OttOfflineScope,
  accountId: string,
): Promise<void> {
  const scoped: OttOfflineStorageScope = `${role}:${accountId}`;
  const legacyIndex = await readIndex(role);
  if (!Object.keys(legacyIndex).length) return;

  const scopedIndex = await readIndex(scoped);
  let changed = false;
  const remaining: Index = {};

  for (const [contentId, row] of Object.entries(legacyIndex)) {
    if (!row) continue;
    if (scopedIndex[contentId]) {
      changed = true;
      continue;
    }
    const localUri = await resolveRowLocalUri({ ...row, contentId }, scoped);
    if (!localUri) {
      // Keep legacy metadata until the file can be remounted after an update.
      remaining[contentId] = row;
      continue;
    }
    scopedIndex[contentId] = {
      ...row,
      contentId,
      localUri,
      fileName: row.fileName || fileNameFromUri(localUri),
      ownerScope: scoped,
    };
    changed = true;
  }

  if (changed) {
    await writeIndex(scopedIndex, scoped);
    await writeIndex(remaining, role);
    emitOttOfflineIndexChanged(scoped);
  }
}

/**
 * Rebuild index rows for account-scoped files still on disk after an update pruned stale absolute URIs.
 * Only claims files named for this exact account scope (never sibling accounts).
 */
async function recoverAccountFilesFromDisk(scope: OttOfflineStorageScope): Promise<boolean> {
  if (!requireAccountScope(scope)) return false;
  let names: string[] = [];
  try {
    names = await FileSystem.readDirectoryAsync(await ensureOttOfflineDir());
  } catch {
    return false;
  }

  const prefix = `${safeScopeKey(scope)}_`;
  const dir = await ensureOttOfflineDir();
  const index = await readIndex(scope);
  let changed = false;

  for (const rawName of names) {
    const name = decodePathPart(rawName);
    if (!isMp4Name(name) || !name.startsWith(prefix)) continue;
    const contentId = name.slice(prefix.length).replace(/\.mp4$/i, '');
    if (!contentId || index[contentId]) continue;

    const localUri = `${dir}${rawName}`;
    if (!(await uriExists(localUri))) continue;
    const bytes = await bytesForUri(localUri);

    index[contentId] = indexRowFromDiskFile(contentId, localUri, name, scope, bytes);
    changed = true;
  }

  if (changed) {
    await writeIndex(index, scope);
    emitOttOfflineIndexChanged(scope);
  }
  return changed;
}

/**
 * Claim pre-account-scope files (`teacher_<contentId>.mp4`) still on disk when the legacy
 * AsyncStorage index was pruned by an older build after an app update.
 */
async function recoverLegacyRoleFilesFromDisk(scope: OttOfflineStorageScope): Promise<boolean> {
  const { role, accountId } = splitStorageScope(scope);
  if (!accountId) return false;

  let names: string[] = [];
  try {
    names = await FileSystem.readDirectoryAsync(await ensureOttOfflineDir());
  } catch {
    return false;
  }

  const legacyPrefix = `${role}_`;
  const dir = await ensureOttOfflineDir();
  const index = await readIndex(scope);
  let changed = false;

  for (const rawName of names) {
    const name = decodePathPart(rawName);
    if (!isMp4Name(name)) continue;
    if (!name.startsWith(legacyPrefix) || name.startsWith(`${role}:`)) continue;
    if (fileNameOwnedByOtherAccount(name, scope)) continue;

    const contentId = name.slice(legacyPrefix.length).replace(/\.mp4$/i, '');
    if (!contentId || index[contentId]) continue;

    const localUri = `${dir}${rawName}`;
    if (!(await uriExists(localUri))) continue;
    const bytes = await bytesForUri(localUri);

    index[contentId] = indexRowFromDiskFile(contentId, localUri, name, scope, bytes);
    changed = true;
  }

  if (changed) {
    await writeIndex(index, scope);
    emitOttOfflineIndexChanged(scope);
  }
  return changed;
}

/** Avoid re-scanning disk on every Downloads refresh / play tap in the same session. */
const healOfflineInFlight = new Map<string, Promise<void>>();
const healOfflineDoneAt = new Map<string, number>();
const HEAL_OFFLINE_TTL_MS = 15_000;

/** Heal indexes + remount paths after documentDirectory changes (native app updates). */
async function healOfflineIndexForScope(scope: OttOfflineStorageScope): Promise<void> {
  if (!requireAccountScope(scope)) return;
  const key = String(scope);
  const doneAt = healOfflineDoneAt.get(key) || 0;
  if (Date.now() - doneAt < HEAL_OFFLINE_TTL_MS) return;

  const existing = healOfflineInFlight.get(key);
  if (existing) {
    await existing;
    return;
  }

  const run = (async () => {
    const { role, accountId } = splitStorageScope(scope);
    if (accountId) await migrateLegacyOfflineToScoped(role, accountId);
    await recoverAccountFilesFromDisk(scope);
    await recoverLegacyRoleFilesFromDisk(scope);
    healOfflineDoneAt.set(key, Date.now());
  })().finally(() => {
    healOfflineInFlight.delete(key);
  });

  healOfflineInFlight.set(key, run);
  await run;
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
    throw new Error('Device storage is not available - offline downloads require persistent app storage');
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
  await healOfflineIndexForScope(scope);

  let index = await readIndex(scope);
  let row = index[contentId];

  if (!row) {
    const foundUri = await findOfflineFileOnDisk(scope, contentId);
    if (!foundUri) return null;
    const fileName = fileNameFromUri(foundUri);
    const bytes = await bytesForUri(foundUri);
    row = indexRowFromDiskFile(contentId, foundUri, fileName, scope, bytes);
    index[contentId] = row;
    await writeIndex(index, scope);
    emitOttOfflineIndexChanged(scope);
    return row;
  }

  if (!rowBelongsToScope(row, scope)) return null;

  const localUri = await resolveRowLocalUri({ ...row, contentId }, scope);
  if (!localUri) return null;

  if (
    localUri !== row.localUri ||
    !row.fileName ||
    !row.ownerScope ||
    String(row.ownerScope) !== String(scope)
  ) {
    index[contentId] = {
      ...row,
      contentId,
      localUri,
      fileName: row.fileName || fileNameFromUri(localUri),
      ownerScope: scope,
    };
    await writeIndex(index, scope);
    return index[contentId];
  }
  return { ...row, contentId, localUri };
}

export async function listOfflineFiles(
  scope: OttOfflineStorageScope = 'student',
): Promise<OfflineOttFile[]> {
  if (!requireAccountScope(scope)) return [];
  await healOfflineIndexForScope(scope);

  const index = await readIndex(scope);
  const valid: OfflineOttFile[] = [];
  let changed = false;

  for (const [contentId, row] of Object.entries(index)) {
    if (!row) {
      delete index[contentId];
      changed = true;
      continue;
    }

    if (!rowBelongsToScope(row, scope)) {
      // Drop only bad index refs — never delete another account's on-disk file.
      delete index[contentId];
      changed = true;
      continue;
    }

    const localUri = await resolveRowLocalUri({ ...row, contentId }, scope);
    if (!localUri) {
      // Keep metadata after app updates — do not permanently prune; next open can remount.
      continue;
    }

    const next: OfflineOttFile = {
      ...row,
      contentId,
      localUri,
      fileName: row.fileName || fileNameFromUri(localUri),
      ownerScope: scope,
    };
    if (
      next.localUri !== row.localUri ||
      next.fileName !== row.fileName ||
      String(row.ownerScope || '') !== String(scope) ||
      !row.localUri
    ) {
      index[contentId] = next;
      changed = true;
    }
    valid.push(next);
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
  markUserCancelledDownload(scope, contentId);

  const entry = activeDownloadEntries.get(key);
  const resumable = activeDownloadResumables.get(key) || entry?.resumable;
  const title = entry?.title || 'Video';
  const last = entry?.lastProgress || { percent: 0, bytesWritten: 0, bytesExpected: 0 };
  const partialUri = (() => {
    try {
      return resumable?.savable?.().fileUri;
    } catch {
      return undefined;
    }
  })();

  activeDownloadResumables.delete(key);
  activeDownloadEntries.delete(key);
  await removePendingDownload(contentId, scope);

  emitOttDownloadProgress({
    contentId,
    scope,
    title,
    percent: last.percent,
    bytesWritten: last.bytesWritten,
    bytesExpected: last.bytesExpected,
    status: 'cancelled',
  });

  try {
    entry?.reject(new Error('Download cancelled'));
  } catch {
    /* already settled */
  }

  if (resumable) {
    try {
      const cancel = (resumable as FileSystem.DownloadResumable & { cancelAsync?: () => Promise<void> })
        .cancelAsync;
      if (typeof cancel === 'function') {
        await cancel.call(resumable);
      } else {
        await resumable.pauseAsync();
      }
    } catch {
      /* best effort — loop below must still honor userCancelledDownloads */
    }
  }

  // Remove partial file so Cancel truly abandons the save.
  const candidates = [
    partialUri,
    `${await ensureOttOfflineDir().catch(() => '')}${expectedOfflineFileName(scope, contentId)}`,
  ].filter(Boolean) as string[];
  for (const uri of candidates) {
    try {
      await FileSystem.deleteAsync(uri, { idempotent: true });
    } catch {
      /* ignore */
    }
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
  if (isUserCancelledDownload(pending.scope, pending.contentId)) {
    await removePendingDownload(pending.contentId, pending.scope);
    return;
  }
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
    throw new Error('Downloaded file is empty - check network or storage permissions');
  }

  const fileName = fileNameFromUri(resultUri) || expectedOfflineFileName(scope, contentId);
  let stableUri = resultUri;
  try {
    const preferred = `${await ensureOttOfflineDir()}${fileName}`;
    if (preferred !== resultUri) {
      if (await uriExists(preferred)) {
        stableUri = preferred;
      } else if (await uriExists(resultUri)) {
        try {
          await FileSystem.moveAsync({ from: resultUri, to: preferred });
          stableUri = preferred;
        } catch {
          stableUri = resultUri;
        }
      }
    }
  } catch {
    stableUri = resultUri;
  }

  const row: OfflineOttFile = {
    contentId,
    localUri: stableUri,
    fileName,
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
      throw new Error('Session expired - please log in again and retry the download.');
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

  const abortIfUserCancelled = async (): Promise<void> => {
    if (!isUserCancelledDownload(scope, contentId)) return;
    await removePendingDownload(contentId, scope);
    activeDownloadResumables.delete(key);
    activeDownloadEntries.delete(key);
    throw new Error('Download cancelled');
  };

  while (attempts < 12) {
    attempts += 1;
    await abortIfUserCancelled();
    try {
      const result =
        mode === 'resume' ? await resumable.resumeAsync() : await resumable.downloadAsync();

      await abortIfUserCancelled();

      if (!result) {
        // User cancel or parked while screen was off.
        await abortIfUserCancelled();
        if (AppState.currentState !== 'active') {
          await waitForAppActive();
          await abortIfUserCancelled();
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
      clearUserCancelledDownload(scope, contentId);
      return file;
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (
        isUserCancelledDownload(scope, contentId) ||
        /download cancelled|download canceled|cancelled by user|canceled by user/i.test(message)
      ) {
        await removePendingDownload(contentId, scope);
        activeDownloadResumables.delete(key);
        activeDownloadEntries.delete(key);
        throw err instanceof Error ? err : new Error('Download cancelled');
      }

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
        if (isUserCancelledDownload(scope, contentId)) {
          await removePendingDownload(contentId, scope);
          activeDownloadResumables.delete(key);
          activeDownloadEntries.delete(key);
          throw new Error('Download cancelled');
        }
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
      } catch (pauseErr) {
        if (
          isUserCancelledDownload(scope, contentId) ||
          /download cancelled|download canceled/i.test(
            pauseErr instanceof Error ? pauseErr.message : String(pauseErr),
          )
        ) {
          await removePendingDownload(contentId, scope);
          activeDownloadResumables.delete(key);
          activeDownloadEntries.delete(key);
          throw new Error('Download cancelled');
        }
        /* continue with restart */
      }

      if (AppState.currentState !== 'active') {
        await waitForAppActive();
      } else {
        await new Promise((r) => setTimeout(r, 800));
      }
      await abortIfUserCancelled();
      mode = 'resume';
    }
  }

  activeDownloadResumables.delete(key);
  activeDownloadEntries.delete(key);
  throw new Error('Download was interrupted - open the app again to finish saving.');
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

    if (isUserCancelledDownload(job.scope, contentId)) {
      await removePendingDownload(contentId, job.scope);
      continue;
    }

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
        const remountedFileUri = await remountWritableUri(job.fileUri);
        if (remountedFileUri !== job.fileUri) {
          job.fileUri = remountedFileUri;
          await upsertPendingDownload(job);
        }
        const resumable = FileSystem.createDownloadResumable(
          job.url,
          remountedFileUri,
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
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        if (
          isUserCancelledDownload(job.scope, contentId) ||
          /download cancelled|download canceled/i.test(message)
        ) {
          await removePendingDownload(contentId, job.scope);
          return;
        }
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

/** Save remote URL to app storage - use absolute http(s) URLs (often LMS content-download proxy). */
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
    throw new Error('Invalid download URL - video may need to be re-uploaded in OTT Studio');
  }
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    throw new Error(
      'Invalid download URL - video file is not reachable. Try again after re-uploading in OTT Studio.',
    );
  }

  if (!FileSystem.documentDirectory) {
    throw new Error('Device storage is not available');
  }

  const dir = await ensureOttOfflineDir();
  const dest = `${dir}${expectedOfflineFileName(scope, contentId)}`;
  const jobKey = downloadJobKey(scope, contentId);

  // New user-started download — allow retries even if they cancelled this id earlier.
  clearUserCancelledDownload(scope, contentId);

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
  const startDest = await remountWritableUri(parked?.fileUri || dest);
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
    if (isUserCancelledDownload(scope, contentId)) return;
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
      if (isUserCancelledDownload(scope, contentId)) return;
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
      .then((file) => {
        clearUserCancelledDownload(scope, contentId);
        resolve(file);
      })
      .catch(async (err) => {
        const message = err instanceof Error ? err.message : String(err);
        const userCancelled =
          isUserCancelledDownload(scope, contentId) ||
          /download cancelled|download canceled/i.test(message);

        if (userCancelled) {
          await removePendingDownload(contentId, scope);
          // cancelOttDownload already emitted 'cancelled' — don't re-emit as error.
          reject(err instanceof Error ? err : new Error('Download cancelled'));
          return;
        }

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
      const localUri = (await resolveRowLocalUri(row, scope)) || row.localUri;
      const info = await FileSystem.getInfoAsync(localUri);
      if (info.exists) {
        await FileSystem.deleteAsync(localUri, { idempotent: true });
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
