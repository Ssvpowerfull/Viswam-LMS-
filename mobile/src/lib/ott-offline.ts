import * as FileSystem from 'expo-file-system/legacy';
import {
  FileSystemSessionType,
  type DownloadOptions,
} from 'expo-file-system/legacy';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState, type AppStateStatus, Platform } from 'react-native';
import { getToken } from '@/src/lib/api';
import { verifyMp4File } from '@/src/lib/mp4-integrity';

const LEGACY_INDEX_KEYS = {
  student: 'viswam_ott_offline_index_v1',
  admin: 'viswam_ott_offline_admin_v1',
  teacher: 'viswam_ott_offline_teacher_v1',
} as const;

/** In-flight downloads checkpointed when the screen turns off / app backgrounds. */
const PENDING_DOWNLOADS_KEY = 'viswam_ott_pending_downloads_v1';

/**
 * Offline videos live under the app sandbox (`FileSystem.documentDirectory`).
 * Android/iOS delete that tree on uninstall — shared/public storage would survive
 * but would expose protected lesson files outside the app. We keep sandbox + warn.
 */
export const OTT_OFFLINE_STORAGE_POLICY = {
  survivesAppUpdate: true,
  survivesUninstall: false,
  reason:
    'Downloads are stored in private app storage so lessons stay inside Viswam. Uninstalling the app removes them.',
} as const;

/** Short copy for download CTAs and success alerts. */
export const OTT_OFFLINE_UNINSTALL_WARNING_SHORT =
  'Uninstalling the app deletes offline downloads.';

/** Longer copy for Downloads tab / info panels. */
export const OTT_OFFLINE_UNINSTALL_WARNING =
  'Offline videos are saved on this device inside the app. They stay after updates, but uninstalling Viswam removes them — download again after you reinstall.';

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
  /** Original download URL retained as metadata; casting uses the saved file. */
  sourceUrl?: string;
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
  /** Local .vtt/.srt saved next to the video (file:// uri), when available. */
  subtitleLocalUri?: string;
  subtitleFileName?: string;
  /** Public subtitle URL the sidecar was fetched from (online fallback). */
  subtitleSourceUrl?: string;
  subtitleLanguage?: string;
};

export type OfflineDownloadMeta = {
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
  /** Public .vtt/.srt URL to save next to the video for offline captions. */
  subtitleUrl?: string | null;
  subtitleLanguage?: string | null;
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
/** Prevents duplicate resumeParked workers for the same job. */
const resumeSpawnInFlight = new Set<string>();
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
  // Catch up immediately when Downloads / browse mounts mid-transfer.
  for (const entry of activeDownloadEntries.values()) {
    try {
      const p = entry.lastProgress;
      listener({
        contentId: entry.contentId,
        scope: entry.scope,
        title: entry.title,
        percent: p.percent,
        bytesWritten: p.bytesWritten,
        bytesExpected: p.bytesExpected,
        status: 'progress',
      });
    } catch {
      /* ignore subscriber errors */
    }
  }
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

/**
 * Persisted transfers that are starting, parked, or being resumed.
 * Downloads UI uses this snapshot so progress remains visible across navigation
 * and brief gaps before a native DownloadResumable is attached.
 */
export async function listPendingOttDownloads(
  scope?: OttOfflineStorageScope,
): Promise<OttActiveDownloadSnapshot[]> {
  const pending = await readPendingDownloads();
  return Object.values(pending)
    .filter((job) => !scope || scopesOverlap(job.scope, scope))
    .filter((job) => !isUserCancelledDownload(job.scope, job.contentId))
    .map((job) => ({
      contentId: job.contentId,
      scope: job.scope,
      title: resolveOfflineDisplayTitle(job.title, job.contentId, 'Video'),
      percent: Math.max(0, Math.min(100, Number(job.percent) || 0)),
      bytesWritten: Math.max(0, Number(job.bytesWritten) || 0),
      bytesExpected: Math.max(0, Number(job.bytesExpected) || 0),
    }));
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

/** Filesystem-safe scope segment. Colon breaks some Android file:// parsers. */
function safeScopeKey(scope: OttOfflineStorageScope): string {
  return String(scope)
    .replace(/:/g, '-')
    .replace(/[^a-zA-Z0-9_-]/g, '_');
}

/** Prefixes used for this account's files (new dash form + legacy colon form). */
function scopeFileNamePrefixes(scope: OttOfflineStorageScope): string[] {
  const modern = `${safeScopeKey(scope)}_`;
  const legacyColon = `${String(scope)}_`;
  return modern === legacyColon ? [modern] : [modern, legacyColon];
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

/** Subtitle sidecar saved beside the .mp4 (same prefix, .vtt/.srt extension). */
function expectedOfflineSubtitleFileName(
  scope: OttOfflineStorageScope,
  contentId: string,
  sourceUrl: string,
): string {
  const ext = String(sourceUrl || '').toLowerCase().split('?')[0].endsWith('.srt') ? 'srt' : 'vtt';
  return `${safeScopeKey(scope)}_${safeContentId(contentId)}.${ext}`;
}

/**
 * Best-effort sidecar download. Subtitles are tiny and optional, so any
 * failure just means "no offline captions" — never a failed video download.
 */
async function downloadSubtitleSidecar(
  contentId: string,
  scope: OttOfflineStorageScope,
  subtitleUrl: string | null | undefined,
): Promise<{ localUri: string; fileName: string } | null> {
  const url = String(subtitleUrl || '').trim();
  if (!/^https?:\/\//i.test(url)) return null;
  try {
    const fileName = expectedOfflineSubtitleFileName(scope, contentId, url);
    const dest = `${await ensureOttOfflineDir()}${fileName}`;
    const result = await FileSystem.downloadAsync(url, dest);
    if (!result || (result.status && result.status >= 400)) {
      await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => {});
      return null;
    }
    const info = await FileSystem.getInfoAsync(dest);
    if (!info.exists || (info.size != null && info.size < 8)) {
      await FileSystem.deleteAsync(dest, { idempotent: true }).catch(() => {});
      return null;
    }
    return { localUri: dest, fileName };
  } catch (err) {
    // eslint-disable-next-line no-console
    console.warn('[ott-offline] subtitle sidecar download failed', contentId, err);
    return null;
  }
}

function legacyColonOfflineFileName(scope: OttOfflineStorageScope, contentId: string): string {
  return `${String(scope)}_${safeContentId(contentId)}.mp4`;
}

function legacyRoleOfflineFileName(role: OttOfflineScope, contentId: string): string {
  return `${role}_${safeContentId(contentId)}.mp4`;
}

function isMp4Name(name: string): boolean {
  return name.toLowerCase().endsWith('.mp4');
}

/** True when a disk filename is clearly owned by a *different* account scope. */
function fileNameOwnedByOtherAccount(fileName: string, scope: OttOfflineStorageScope): boolean {
  for (const prefix of scopeFileNamePrefixes(scope)) {
    if (fileName.startsWith(prefix)) return false;
  }
  return /^(student|admin|teacher)[:\-][^_/]+_/.test(fileName);
}

/**
 * Rows already stored under this account's index are trusted.
 * Prefer ownerScope (set on every modern download) over filename heuristics.
 */
function rowBelongsToScope(row: OfflineOttFile, scope: OttOfflineStorageScope): boolean {
  if (!requireAccountScope(scope)) return false;

  // Exact account ownership always wins — never drop a just-finished download
  // because of a quirky/encoded filename.
  if (row.ownerScope && String(row.ownerScope) === String(scope)) return true;

  const fileName = row.fileName || fileNameFromUri(row.localUri);
  const { role } = splitStorageScope(scope);

  if (fileName) {
    for (const prefix of scopeFileNamePrefixes(scope)) {
      if (fileName.startsWith(prefix)) return true;
    }
    // Pre-account-scope downloads used `teacher_<id>.mp4` (no colon/dash account id).
    if (fileName.startsWith(`${role}_`) && !/^(student|admin|teacher)[:\-]/.test(fileName)) {
      return true;
    }
    if (fileNameOwnedByOtherAccount(fileName, scope)) return false;
  }

  return !row.ownerScope;
}

function downloadJobKey(scope: OttOfflineStorageScope, contentId: string): string {
  return `${scope}::${contentId}`;
}

/** Active JS transfer or parked checkpoint — not a finished offline library row. */
async function isOttDownloadInFlight(
  scope: OttOfflineStorageScope,
  contentId: string,
): Promise<boolean> {
  const key = downloadJobKey(scope, contentId);
  if (activeDownloadEntries.has(key)) return true;
  const pending = await readPendingDownloads();
  return Boolean(pending[key]);
}

/**
 * True when on-disk bytes look finished vs the known Content-Length / pending size.
 * Unknown expected size → only treat as complete when the caller already knows
 * the download is not in flight.
 */
function isLikelyCompleteOfflineBytes(bytesOnDisk: number, bytesExpected?: number): boolean {
  if (!Number.isFinite(bytesOnDisk) || bytesOnDisk < 64_000) return false;
  const expected = Number(bytesExpected) || 0;
  if (expected > 0) {
    return bytesOnDisk >= Math.floor(expected * 0.98);
  }
  return true;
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
  const trimmed = String(uri || '').trim();
  if (!trimmed) return false;

  const variants = [trimmed, decodePathPart(trimmed)];
  // file:// paths with ":" in the basename confuse some Android Uri parsers — try %3A form.
  const markerIdx = trimmed.indexOf(OTT_OFFLINE_DIR_MARKER);
  if (markerIdx !== -1) {
    const dirPart = trimmed.slice(0, markerIdx + OTT_OFFLINE_DIR_MARKER.length);
    const name = trimmed.slice(markerIdx + OTT_OFFLINE_DIR_MARKER.length);
    if (name.includes(':')) variants.push(`${dirPart}${name.replace(/:/g, '%3A')}`);
    if (/%3A/i.test(name)) variants.push(`${dirPart}${decodePathPart(name)}`);
  }

  const seen = new Set<string>();
  for (const candidate of variants) {
    if (!candidate || seen.has(candidate)) continue;
    seen.add(candidate);
    try {
      const info = await FileSystem.getInfoAsync(candidate);
      if (info.exists) return true;
    } catch {
      /* try next */
    }
  }
  return false;
}

/**
 * File's last-modified time as ISO, or '' when the platform does not report it (HUI-101).
 * The Downloads screen shows no date for '' and sorts it last, rather than showing the recovery time.
 */
async function fileTimeIso(uri: string): Promise<string> {
  try {
    const info = await FileSystem.getInfoAsync(uri);
    if (info.exists && typeof info.modificationTime === 'number' && info.modificationTime > 0) {
      return new Date(info.modificationTime * 1000).toISOString();
    }
  } catch {
    /* unknown time is shown as no date */
  }
  return '';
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
    legacyColonOfflineFileName(scope, contentId),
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

  const prefixes = scopeFileNamePrefixes(scope);
  const legacyPrefix = `${role}_`;
  const suffix = `_${safeId}.mp4`;

  for (const rawName of names) {
    const name = decodePathPart(rawName);
    if (!isMp4Name(name)) continue;
    if (fileNameOwnedByOtherAccount(name, scope)) continue;

    const matchesId =
      name === `${safeId}.mp4` ||
      name.endsWith(suffix) ||
      preferred.includes(name);
    if (!matchesId) continue;

    const ownedHere =
      prefixes.some((p) => name.startsWith(p)) ||
      (name.startsWith(legacyPrefix) && !/^(student|admin|teacher)[:\-]/.test(name)) ||
      name === `${safeId}.mp4`;
    if (!ownedHere) continue;

    const uri = `${dir}${rawName}`;
    if (await uriExists(uri)) return uri;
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
    preferred ? preferred.replace(/:/g, '-') : '',
    preferred ? preferred.replace(/-/g, ':') : '',
    expectedOfflineFileName(scope, row.contentId),
    legacyColonOfflineFileName(scope, row.contentId),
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
    const remounted = `${await ensureOttOfflineDir()}${fileName}`;
    // Only switch paths when the remounted file already has bytes — otherwise keep the
    // original URI so we do not invent an empty sibling and restart from 0%.
    if ((await bytesForUri(remounted)) > 0) return remounted;
    return fileUri;
  } catch {
    return fileUri;
  }
}

/** True when a stored offline title is actually a Mongo id / file hash, not a real name. */
export function isOpaqueOfflineTitle(title: string | undefined | null, contentId?: string): boolean {
  const t = String(title || '').trim();
  if (!t) return true;
  const id = String(contentId || '').trim();
  if (id && t === id) return true;
  // Mongo ObjectId (24 hex) or truncated hash-looking labels
  if (/^[a-f0-9]{20,}$/i.test(t)) return true;
  if (/^[a-f0-9]{12,}\.\.\.[a-f0-9]{2,}$/i.test(t)) return true;
  return false;
}

/** Prefer a human title; never fall back to contentId. */
export function resolveOfflineDisplayTitle(
  title: string | undefined | null,
  contentId?: string,
  fallback = 'Video',
): string {
  const t = String(title || '').trim();
  if (!t || isOpaqueOfflineTitle(t, contentId)) return fallback;
  return t;
}

function indexRowFromDiskFile(
  contentId: string,
  localUri: string,
  fileName: string,
  scope: OttOfflineStorageScope,
  bytes: number,
  existing?: OfflineOttFile,
  preferredTitle?: string,
  fileTime = '',
): OfflineOttFile {
  const titleCandidate = resolveOfflineDisplayTitle(
    preferredTitle || existing?.title,
    contentId,
    'Video',
  );
  return {
    contentId,
    localUri,
    fileName,
    title: titleCandidate,
    bytes: bytes || existing?.bytes || 0,
    downloadedAt: existing?.downloadedAt || fileTime,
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

  const prefixes = scopeFileNamePrefixes(scope);
  const dir = await ensureOttOfflineDir();
  const index = await readIndex(scope);
  const pending = await readPendingDownloads();
  let changed = false;

  for (const rawName of names) {
    const name = decodePathPart(rawName);
    if (!isMp4Name(name)) continue;
    const matchedPrefix = prefixes.find((prefix) => name.startsWith(prefix));
    if (!matchedPrefix) continue;
    const contentId = name.slice(matchedPrefix.length).replace(/\.mp4$/i, '');
    if (!contentId || index[contentId]) continue;

    const jobKey = downloadJobKey(scope, contentId);
    // Still downloading / parked — do not invent a finished "Play" row from a partial file.
    if (activeDownloadEntries.has(jobKey) || pending[jobKey]) continue;

    const localUri = `${dir}${rawName}`;
    if (!(await uriExists(localUri))) continue;
    const bytes = await bytesForUri(localUri);
    if (!isLikelyCompleteOfflineBytes(bytes)) continue;

    index[contentId] = indexRowFromDiskFile(
      contentId,
      localUri,
      name,
      scope,
      bytes,
      undefined,
      undefined,
      await fileTimeIso(localUri),
    );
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
  const pending = await readPendingDownloads();
  let changed = false;

  for (const rawName of names) {
    const name = decodePathPart(rawName);
    if (!isMp4Name(name)) continue;
    if (!name.startsWith(legacyPrefix) || /^(student|admin|teacher)[:\-]/.test(name)) continue;
    if (fileNameOwnedByOtherAccount(name, scope)) continue;

    const contentId = name.slice(legacyPrefix.length).replace(/\.mp4$/i, '');
    if (!contentId || index[contentId]) continue;

    const jobKey = downloadJobKey(scope, contentId);
    if (activeDownloadEntries.has(jobKey) || pending[jobKey]) continue;

    const localUri = `${dir}${rawName}`;
    if (!(await uriExists(localUri))) continue;
    const bytes = await bytesForUri(localUri);
    if (!isLikelyCompleteOfflineBytes(bytes)) continue;

    index[contentId] = indexRowFromDiskFile(
      contentId,
      localUri,
      name,
      scope,
      bytes,
      undefined,
      undefined,
      await fileTimeIso(localUri),
    );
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

function invalidateOttOfflineHealCache(scope?: OttOfflineStorageScope): void {
  if (!scope) {
    healOfflineDoneAt.clear();
    healOfflineInFlight.clear();
    return;
  }
  const key = String(scope);
  healOfflineDoneAt.delete(key);
  healOfflineInFlight.delete(key);
}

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
  // App-private sandbox: survives updates, wiped by OS on uninstall (see OTT_OFFLINE_STORAGE_POLICY).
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

  // Never treat an in-progress / parked download as a finished offline file.
  if (await isOttDownloadInFlight(scope, contentId)) return null;

  let index = await readIndex(scope);
  let row = index[contentId];

  if (!row) {
    // Do not invent a library row from a partial .mp4 on disk. Finished rows are
    // written only by finalizeDownloadedFile / recover* (which skip in-flight jobs).
    return null;
  }

  if (!rowBelongsToScope(row, scope)) return null;

  const localUri = await resolveRowLocalUri({ ...row, contentId }, scope);
  if (!localUri) return null;

  if (
    localUri !== row.localUri ||
    !row.fileName ||
    !row.ownerScope ||
    String(row.ownerScope) !== String(scope) ||
    isOpaqueOfflineTitle(row.title, contentId)
  ) {
    index[contentId] = {
      ...row,
      contentId,
      localUri,
      fileName: row.fileName || fileNameFromUri(localUri),
      ownerScope: scope,
      title: resolveOfflineDisplayTitle(row.title, contentId, 'Video'),
    };
    await writeIndex(index, scope);
    return index[contentId];
  }
  return {
    ...row,
    contentId,
    localUri,
    title: resolveOfflineDisplayTitle(row.title, contentId, 'Video'),
  };
}

export async function listOfflineFiles(
  scope: OttOfflineStorageScope = 'student',
): Promise<OfflineOttFile[]> {
  if (!requireAccountScope(scope)) return [];
  await healOfflineIndexForScope(scope);

  const index = await readIndex(scope);
  const pending = await readPendingDownloads();
  const valid: OfflineOttFile[] = [];
  let changed = false;

  for (const [contentId, row] of Object.entries(index)) {
    if (!row) {
      delete index[contentId];
      changed = true;
      continue;
    }

    if (!rowBelongsToScope(row, scope)) {
      // Drop only foreign index refs — never delete this account's owned rows.
      delete index[contentId];
      changed = true;
      continue;
    }

    const jobKey = downloadJobKey(scope, contentId);
    const parked = pending[jobKey];
    // In-progress transfers must not appear as Play-ready library rows.
    if (activeDownloadEntries.has(jobKey)) {
      delete index[contentId];
      changed = true;
      continue;
    }
    if (parked) {
      const diskUri =
        (await resolveRowLocalUri({ ...row, contentId }, scope)) || row.localUri || '';
      const diskBytes = diskUri ? await bytesForUri(diskUri) : 0;
      const expected = parked.bytesExpected || 0;
      const complete =
        (parked.percent || 0) >= 100 ||
        isLikelyCompleteOfflineBytes(diskBytes, expected || undefined);
      if (!complete) {
        delete index[contentId];
        changed = true;
        continue;
      }
    }

    let localUri = await resolveRowLocalUri({ ...row, contentId }, scope);
    if (!localUri) {
      // Owner-scoped rows should still surface: rebuild the expected path so Downloads
      // does not stay empty after a successful save with a quirky absolute URI.
      try {
        const expected = `${await ensureOttOfflineDir()}${expectedOfflineFileName(scope, contentId)}`;
        const legacyColon = `${await ensureOttOfflineDir()}${legacyColonOfflineFileName(scope, contentId)}`;
        if (await uriExists(expected)) localUri = expected;
        else if (await uriExists(legacyColon)) localUri = legacyColon;
        else if (row.localUri) {
          const remounted = await remountWritableUri(row.localUri);
          if (await uriExists(remounted)) localUri = remounted;
        }
      } catch {
        /* ignore */
      }
    }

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
      title: resolveOfflineDisplayTitle(row.title, contentId, 'Video'),
    };
    if (
      next.localUri !== row.localUri ||
      next.fileName !== row.fileName ||
      next.title !== row.title ||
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
  const key = downloadJobKey(pending.scope, pending.contentId);
  // Every in-memory layer (coalesceProgress, component state) already
  // guards bytesWritten/bytesExpected against going backward, but those
  // guards live in memory that gets wiped on app restart / entry
  // recreation — the NEXT resume reseeds itself straight from this
  // persisted record (see job.bytesExpected reads around
  // resumeParkedOttDownloads/spawnResumeForJob). If this write ever
  // persisted a smaller value than what was already on disk (a stale
  // progress tick, a race between two in-flight writes), the resumed
  // download would visibly show a smaller "of X MB" than the user saw
  // before — the bug this fixes. Enforce the same monotonic guarantee at
  // the one place a resume actually reads from.
  const existing = map[key];
  const merged: PendingOttDownload =
    existing && existing.contentId === pending.contentId
      ? {
          ...pending,
          bytesWritten: Math.max(existing.bytesWritten || 0, pending.bytesWritten || 0),
          bytesExpected: Math.max(existing.bytesExpected || 0, pending.bytesExpected || 0),
          percent: Math.max(existing.percent || 0, pending.percent || 0),
        }
      : pending;
  map[key] = merged;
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
  const written = Math.max(0, Number.isFinite(bytesWritten) ? bytesWritten : 0);
  const expected =
    Number.isFinite(bytesExpected) && bytesExpected > 0 ? bytesExpected : 0;
  const percent =
    expected > 0
      ? Math.min(100, Math.round((written / expected) * 100))
      : written > 0
        ? 1
        : 0;
  return { percent, bytesWritten: written, bytesExpected: expected };
}

function parseResumeBytes(resumeData?: string | null): number {
  const n = Number(resumeData);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * Android resumes by re-opening the destination in append mode and writing whatever
 * the server sends. iOS hands the transfer to NSURLSession, which writes to its own
 * temp file and moves it into place, so a full-body response there is merely wasteful
 * rather than corrupting. Only Android needs the range guards.
 */
const RESUME_APPENDS_TO_FILE = Platform.OS === 'android';

/** Marks a finished-but-broken file so the caller restarts instead of retrying the tail. */
const CORRUPT_DOWNLOAD_MARKER = 'OTT_DOWNLOAD_CORRUPT';
/** How many times one job may throw away its bytes and start over. */
const MAX_DOWNLOAD_RESTARTS = 2;
const RANGE_PROBE_TIMEOUT_MS = 12_000;

function isCorruptDownloadError(err: unknown): boolean {
  const message = err instanceof Error ? err.message : String(err || '');
  return message.includes(CORRUPT_DOWNLOAD_MARKER);
}

/**
 * expo-file-system resumes by appending the response body to the bytes already on
 * disk, so a resume is only safe when the server answered with a 206 slice. A 200
 * means the whole file was replayed on top of the partial one: the MP4 still opens,
 * but every sample offset past the splice is wrong — the video glitches and the
 * timeline jumps as soon as you seek.
 */
function isPartialContentResult(result: FileSystem.FileSystemDownloadResult): boolean {
  if (result.status === 206) return true;
  const headers = (result.headers || {}) as Record<string, string>;
  return Object.keys(headers).some((name) => name.toLowerCase() === 'content-range');
}

type RangeSupport = 'supported' | 'unsupported' | 'unknown';

/** Ask for a single byte: only a real 206 proves the host honours `Range`. */
async function probeRangeSupport(
  url: string,
  headers: Record<string, string>,
): Promise<RangeSupport> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), RANGE_PROBE_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      method: 'GET',
      headers: { ...headers, Range: 'bytes=0-0' },
      signal: controller.signal,
    });
    try {
      await res.arrayBuffer();
    } catch {
      /* body drain is best-effort */
    }
    if (res.status === 206) return 'supported';
    if (res.status === 200) return 'unsupported';
    return 'unknown';
  } catch {
    // Offline or blocked probe — say nothing rather than throw away good bytes.
    return 'unknown';
  } finally {
    clearTimeout(timer);
  }
}

async function discardPartialDownload(fileUri: string): Promise<void> {
  try {
    await FileSystem.deleteAsync(fileUri, { idempotent: true });
  } catch {
    /* nothing to remove */
  }
}

/**
 * Clear a parked partial when the host cannot serve ranges, so the retry starts from
 * zero instead of appending a second copy of the file onto it. `unknown` keeps the
 * partial — the 206 check after the transfer still catches a bad append.
 */
async function resumeDataSafeToUse(
  contentId: string,
  scope: OttOfflineStorageScope,
  url: string,
  fileUri: string,
  headers: Record<string, string>,
  resumeData: string | undefined,
): Promise<string | undefined> {
  if (!parseResumeBytes(resumeData)) return undefined;
  if (!RESUME_APPENDS_TO_FILE) return resumeData;
  const support = await probeRangeSupport(url, headers);
  if (support !== 'unsupported') return resumeData;
  await discardPartialDownload(fileUri);
  await removePendingDownload(contentId, scope);
  return undefined;
}

/**
 * Android resumeData is "bytes already on disk". savable().resumeData stays stale until pause,
 * so always prefer the real partial file size (and live progress) over the stored string.
 */
async function resolveBestResumeData(
  fileUri: string,
  storedResumeData?: string | null,
  progressBytes?: number,
): Promise<string | undefined> {
  const fromDisk = await bytesForUri(fileUri);
  const fromStored = parseResumeBytes(storedResumeData);
  const fromProgress =
    typeof progressBytes === 'number' && Number.isFinite(progressBytes) && progressBytes > 0
      ? Math.floor(progressBytes)
      : 0;
  const best = Math.max(fromDisk, fromStored, fromProgress);
  return best > 0 ? String(best) : undefined;
}

/** Keep UI/resume watermarks from jumping backwards (e.g. 50% → 20% after screen unlock). */
function coalesceProgress(
  prev: OttDownloadProgress | undefined,
  next: OttDownloadProgress,
): OttDownloadProgress {
  if (!prev) return next;
  const bytesWritten = Math.max(prev.bytesWritten || 0, next.bytesWritten || 0);
  const bytesExpected = Math.max(prev.bytesExpected || 0, next.bytesExpected || 0);
  const fromBytes =
    bytesExpected > 0 ? Math.min(100, Math.round((bytesWritten / bytesExpected) * 100)) : 0;
  // Never drop below the prior % — Android often reports 0 written right after a resume/recreate.
  const percent = Math.max(prev.percent || 0, next.percent || 0, fromBytes);
  return {
    percent,
    bytesWritten,
    bytesExpected,
  };
}

/** Push current in-flight % to every subscriber (Downloads tab, video detail, browse). */
function broadcastActiveDownloadProgress(): void {
  for (const entry of activeDownloadEntries.values()) {
    const p = entry.lastProgress;
    emitOttDownloadProgress({
      contentId: entry.contentId,
      scope: entry.scope,
      title: entry.title,
      percent: p.percent,
      bytesWritten: p.bytesWritten,
      bytesExpected: p.bytesExpected,
      status: 'progress',
    });
  }
}

function applyMonotonicProgress(
  key: string,
  next: OttDownloadProgress,
): OttDownloadProgress {
  const live = activeDownloadEntries.get(key);
  const merged = coalesceProgress(live?.lastProgress, next);
  if (live) live.lastProgress = merged;
  return merged;
}

function progressUnchanged(
  prev: OttDownloadProgress | undefined,
  next: OttDownloadProgress,
): boolean {
  return (
    !!prev &&
    prev.percent === next.percent &&
    prev.bytesWritten === next.bytesWritten &&
    prev.bytesExpected === next.bytesExpected
  );
}

/**
 * Apply monotonic merge and notify UI only when % / bytes actually change.
 * FileSystem can fire dozens of identical ticks per second — updating React on
 * every tick caused "Maximum update depth exceeded" in Downloads / detail screens.
 */
function publishDownloadProgress(
  key: string,
  contentId: string,
  scope: OttOfflineStorageScope,
  title: string,
  next: OttDownloadProgress,
  onProgress?: (progress: OttDownloadProgress) => void,
): OttDownloadProgress {
  const prev = activeDownloadEntries.get(key)?.lastProgress;
  const merged = applyMonotonicProgress(key, next);
  if (progressUnchanged(prev, merged)) {
    return merged;
  }
  onProgress?.(merged);
  emitOttDownloadProgress({
    contentId,
    scope,
    title,
    percent: merged.percent,
    bytesWritten: merged.bytesWritten,
    bytesExpected: merged.bytesExpected,
    status: 'progress',
  });
  return merged;
}

async function finalizeDownloadedFile(
  contentId: string,
  resultUri: string,
  title: string,
  sourceUrl: string,
  scope: OttOfflineStorageScope,
  meta: OfflineDownloadMeta | undefined,
  onProgress?: (progress: OttDownloadProgress) => void,
  bytesExpected?: number,
): Promise<OfflineOttFile> {
  const info = await FileSystem.getInfoAsync(resultUri);
  const bytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
  if (!bytes) {
    throw new Error('Downloaded file is empty - check network or storage permissions');
  }

  // Never promote a file we have not proved is whole — a spliced or truncated MP4
  // plays for a while and then glitches, which is far worse than a failed download.
  const expected = Number(bytesExpected) || 0;
  if (expected > 0 && bytes !== expected) {
    await discardPartialDownload(resultUri);
    throw new Error(
      `${CORRUPT_DOWNLOAD_MARKER}: saved ${bytes} bytes, server reported ${expected}`,
    );
  }

  const integrity = await verifyMp4File(resultUri);
  if (!integrity.ok) {
    await discardPartialDownload(resultUri);
    throw new Error(`${CORRUPT_DOWNLOAD_MARKER}: ${integrity.reason}`);
  }

  const done: OttDownloadProgress = { percent: 100, bytesWritten: bytes, bytesExpected: bytes };
  onProgress?.(done);

  const fileName = expectedOfflineFileName(scope, contentId);
  let stableUri = resultUri;
  try {
    const preferred = `${await ensureOttOfflineDir()}${fileName}`;
    if (preferred !== resultUri) {
      if (await uriExists(resultUri)) {
        try {
          await FileSystem.moveAsync({ from: resultUri, to: preferred });
          stableUri = preferred;
        } catch {
          stableUri = resultUri;
        }
      } else if (await uriExists(preferred)) {
        stableUri = preferred;
      }
    } else if (await uriExists(preferred)) {
      stableUri = preferred;
    }
  } catch {
    stableUri = resultUri;
  }

  const subtitleSourceUrl = String(meta?.subtitleUrl || '').trim() || undefined;
  const sidecar = subtitleSourceUrl
    ? await downloadSubtitleSidecar(contentId, scope, subtitleSourceUrl)
    : null;

  const row: OfflineOttFile = {
    contentId,
    localUri: stableUri,
    fileName,
    title: resolveOfflineDisplayTitle(title, contentId, 'Video'),
    bytes,
    downloadedAt: new Date().toISOString(),
    ownerScope: scope,
    sourceUrl,
    classNumber: meta?.classNumber?.trim() || undefined,
    subjectName: meta?.subjectName?.trim() || undefined,
    productCode: meta?.productCode?.trim() || undefined,
    subtitleLocalUri: sidecar?.localUri,
    subtitleFileName: sidecar?.fileName,
    subtitleSourceUrl,
    subtitleLanguage: String(meta?.subtitleLanguage || '').trim() || undefined,
  };

  const index = await readIndex(scope);
  index[contentId] = row;
  await writeIndex(index, scope);
  await removePendingDownload(contentId, scope);
  invalidateOttOfflineHealCache(scope);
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

const DOWNLOAD_NOT_AVAILABLE = 'Download not available for this video';

async function readDownloadErrorMessage(uri: string | null | undefined): Promise<string> {
  const path = String(uri || '').trim();
  if (!path) return '';
  try {
    const info = await FileSystem.getInfoAsync(path);
    if (!info.exists || !('size' in info) || !info.size || info.size > 8192) return '';
    const text = await FileSystem.readAsStringAsync(path);
    const parsed = JSON.parse(text) as { message?: string };
    return String(parsed?.message || '').trim();
  } catch {
    return '';
  }
}

async function assertHttpResult(result: FileSystem.FileSystemDownloadResult): Promise<void> {
  if (result.status >= 200 && result.status < 300) return;
  const serverMessage = await readDownloadErrorMessage(result.uri);
  if (result.uri) {
    await FileSystem.deleteAsync(result.uri, { idempotent: true }).catch(() => undefined);
  }
  if (result.status === 401) {
    throw new Error('Session expired - please log in again and retry the download.');
  }
  if (serverMessage) {
    throw new Error(serverMessage);
  }
  if (result.status === 404) {
    throw new Error(DOWNLOAD_NOT_AVAILABLE);
  }
  throw new Error(`Download failed (HTTP ${result.status})`);
}

/**
 * Persist in-flight download state for crash recovery — do NOT pause the native transfer.
 * Pausing on screen-off was stopping downloads until the user unlocked the phone.
 */
async function checkpointActiveDownloadsForBackground(): Promise<void> {
  if (parkingDownloads || activeDownloadEntries.size === 0) return;
  parkingDownloads = true;
  try {
    const entries = [...activeDownloadEntries.values()];
    for (const entry of entries) {
      try {
        const savable = entry.resumable.savable();
        const fileUri = await remountWritableUri(savable.fileUri);
        const last = entry.lastProgress;
        const resumeData = await resolveBestResumeData(
          fileUri,
          savable.resumeData,
          last.bytesWritten,
        );
        const bytesWritten = Math.max(last.bytesWritten || 0, parseResumeBytes(resumeData));
        const bytesExpected = last.bytesExpected || 0;
        const percent =
          bytesExpected > 0
            ? Math.min(100, Math.round((bytesWritten / bytesExpected) * 100))
            : last.percent || 0;
        entry.lastProgress = { percent, bytesWritten, bytesExpected };
        await upsertPendingDownload({
          contentId: entry.contentId,
          scope: entry.scope,
          title: entry.title,
          url: savable.url,
          fileUri,
          headers: (savable.options?.headers as Record<string, string>) || {},
          resumeData,
          meta: entry.meta,
          percent,
          bytesWritten,
          bytesExpected,
        });
      } catch {
        /* ignore — transfer keeps running */
      }
    }
  } finally {
    parkingDownloads = false;
  }
}

async function delayMs(ms: number): Promise<void> {
  await new Promise((r) => setTimeout(r, ms));
}

function buildDownloadResumable(
  url: string,
  fileUri: string,
  headers: Record<string, string>,
  resumeData: string | undefined,
  onNativeProgress: (progress: {
    totalBytesWritten: number;
    totalBytesExpectedToWrite: number;
  }) => void,
): FileSystem.DownloadResumable {
  return FileSystem.createDownloadResumable(
    url,
    fileUri,
    downloadOptions(headers),
    onNativeProgress,
    resumeData,
  );
}

/**
 * Drive one DownloadResumable to completion.
 * - `fresh`: call downloadAsync() — use for new instances (constructor may already hold resumeData).
 * - `resume`: call resumeAsync() — only after pauseAsync() on THIS same instance.
 * Never call resumeAsync() on a freshly constructed resumable; that restarts from 0% on Android.
 */
async function runResumableUntilComplete(
  entry: ActiveDownloadEntry,
  startMode: 'fresh' | 'resume',
): Promise<OfflineOttFile> {
  const { contentId, scope, title, meta, onProgress } = entry;
  const key = downloadJobKey(scope, contentId);
  activeDownloadResumables.set(key, entry.resumable);
  activeDownloadEntries.set(key, entry);

  let mode = startMode;
  let attempts = 0;
  let pausedThisInstance = startMode === 'resume';
  let restartsFromZero = 0;

  const handleNativeProgress = (progress: {
    totalBytesWritten: number;
    totalBytesExpectedToWrite: number;
  }) => {
    if (isUserCancelledDownload(scope, contentId)) return;
    const next = progressFromNative(
      progress.totalBytesWritten,
      progress.totalBytesExpectedToWrite,
    );
    publishDownloadProgress(key, contentId, scope, title, next, onProgress);
  };

  const abortIfUserCancelled = async (): Promise<void> => {
    if (!isUserCancelledDownload(scope, contentId)) return;
    await removePendingDownload(contentId, scope);
    activeDownloadResumables.delete(key);
    activeDownloadEntries.delete(key);
    throw new Error('Download cancelled');
  };

  const attachResumable = (
    resumable: FileSystem.DownloadResumable,
    nextMode: 'fresh' | 'resume',
  ) => {
    entry.resumable = resumable;
    activeDownloadResumables.set(key, resumable);
    mode = nextMode;
    pausedThisInstance = nextMode === 'resume';
  };

  const checkpointFromSavable = async (
    savable: {
      url: string;
      fileUri: string;
      resumeData?: string;
      options?: { headers?: Record<string, string> };
    },
    hintBytes?: number,
  ) => {
    const fileUri = await remountWritableUri(savable.fileUri);
    const resumeData = await resolveBestResumeData(
      fileUri,
      savable.resumeData,
      hintBytes ?? entry.lastProgress.bytesWritten,
    );
    const bytesWritten = Math.max(
      entry.lastProgress.bytesWritten || 0,
      parseResumeBytes(resumeData),
    );
    entry.lastProgress = coalesceProgress(entry.lastProgress, {
      percent: entry.lastProgress.percent,
      bytesWritten,
      bytesExpected: entry.lastProgress.bytesExpected,
    });
    await upsertPendingDownload({
      contentId,
      scope,
      title,
      url: savable.url,
      fileUri,
      headers: (savable.options?.headers as Record<string, string>) || {},
      resumeData,
      meta,
      percent: entry.lastProgress.percent,
      bytesWritten: entry.lastProgress.bytesWritten,
      bytesExpected: entry.lastProgress.bytesExpected,
    });
    return { fileUri, resumeData, url: savable.url, headers: (savable.options?.headers as Record<string, string>) || {} };
  };

  const recreateFromCheckpoint = async (): Promise<void> => {
    const pending = (await readPendingDownloads())[key];
    const savable = (() => {
      try {
        return entry.resumable.savable();
      } catch {
        return null;
      }
    })();
    const url = pending?.url || savable?.url;
    const headers =
      (pending?.headers && Object.keys(pending.headers).length
        ? pending.headers
        : (savable?.options?.headers as Record<string, string>) || {}) || {};
    if (!url) return;

    const preferredUri =
      pending?.fileUri ||
      savable?.fileUri ||
      `${await ensureOttOfflineDir()}${expectedOfflineFileName(scope, contentId)}`;
    const fileUri = await remountWritableUri(preferredUri);
    const resumeData = await resolveBestResumeData(
      fileUri,
      pending?.resumeData || savable?.resumeData,
      entry.lastProgress.bytesWritten,
    );
    const bytesWritten = Math.max(
      entry.lastProgress.bytesWritten || 0,
      parseResumeBytes(resumeData),
      pending?.bytesWritten || 0,
    );
    entry.lastProgress = coalesceProgress(entry.lastProgress, {
      percent: entry.lastProgress.percent,
      bytesWritten,
      bytesExpected: Math.max(entry.lastProgress.bytesExpected || 0, pending?.bytesExpected || 0),
    });
    await upsertPendingDownload({
      contentId,
      scope,
      title,
      url,
      fileUri,
      headers,
      resumeData,
      meta,
      percent: entry.lastProgress.percent,
      bytesWritten: entry.lastProgress.bytesWritten,
      bytesExpected: entry.lastProgress.bytesExpected,
    });
    // Restore UI immediately after recreate (before the next native tick).
    onProgress?.(entry.lastProgress);
    emitOttDownloadProgress({
      contentId,
      scope,
      title,
      percent: entry.lastProgress.percent,
      bytesWritten: entry.lastProgress.bytesWritten,
      bytesExpected: entry.lastProgress.bytesExpected,
      status: 'progress',
    });

    const resumable = buildDownloadResumable(url, fileUri, headers, resumeData, handleNativeProgress);
    // New instance already carries resumeData — must use downloadAsync, not resumeAsync.
    attachResumable(resumable, 'fresh');
  };

  /**
   * Throw the partial file away and transfer the whole video again.
   * Used when the host answered a ranged resume with a full body (the append would
   * splice the MP4) or when the finished file failed its integrity check.
   */
  const restartFromZero = async (reason: string): Promise<void> => {
    restartsFromZero += 1;
    const savable = (() => {
      try {
        return entry.resumable.savable();
      } catch {
        return null;
      }
    })();
    const pending = (await readPendingDownloads())[key];
    const url = pending?.url || savable?.url;
    if (!url) {
      throw new Error('Download failed - the video link is no longer available. Try again.');
    }
    const headers =
      (pending?.headers && Object.keys(pending.headers).length
        ? pending.headers
        : (savable?.options?.headers as Record<string, string>) || {}) || {};
    const preferredUri =
      pending?.fileUri ||
      savable?.fileUri ||
      `${await ensureOttOfflineDir()}${expectedOfflineFileName(scope, contentId)}`;
    const fileUri = await remountWritableUri(preferredUri);

    console.warn(`[ott-offline] restarting "${title}" from 0% — ${reason}`);
    await discardPartialDownload(fileUri);
    // Drop the parked row first: upsert merges watermarks with Math.max, so the
    // reset percentage would otherwise be swallowed by the old one.
    await removePendingDownload(contentId, scope);

    entry.lastProgress = { percent: 0, bytesWritten: 0, bytesExpected: 0 };
    onProgress?.(entry.lastProgress);
    emitOttDownloadProgress({
      contentId,
      scope,
      title,
      percent: 0,
      bytesWritten: 0,
      bytesExpected: 0,
      status: 'progress',
    });
    await upsertPendingDownload({
      contentId,
      scope,
      title,
      url,
      fileUri,
      headers,
      meta,
      percent: 0,
      bytesWritten: 0,
      bytesExpected: 0,
    });

    attachResumable(
      buildDownloadResumable(url, fileUri, headers, undefined, handleNativeProgress),
      'fresh',
    );
  };

  while (attempts < 12) {
    attempts += 1;
    await abortIfUserCancelled();
    try {
      const attemptResumeBytes = parseResumeBytes(
        (() => {
          try {
            return entry.resumable.savable().resumeData;
          } catch {
            return undefined;
          }
        })(),
      );
      const result =
        mode === 'resume' && pausedThisInstance
          ? await entry.resumable.resumeAsync()
          : await entry.resumable.downloadAsync();

      await abortIfUserCancelled();

      if (!result) {
        // Cancel, OS interrupt, or bridge blip — sync resume offset from disk, then retry.
        await abortIfUserCancelled();
        try {
          const pauseState = await entry.resumable.pauseAsync();
          if (isUserCancelledDownload(scope, contentId)) {
            await removePendingDownload(contentId, scope);
            activeDownloadResumables.delete(key);
            activeDownloadEntries.delete(key);
            throw new Error('Download cancelled');
          }
          await checkpointFromSavable(pauseState, entry.lastProgress.bytesWritten);
          pausedThisInstance = true;
          mode = 'resume';
        } catch (syncErr) {
          if (
            isUserCancelledDownload(scope, contentId) ||
            /download cancelled|download canceled/i.test(
              syncErr instanceof Error ? syncErr.message : String(syncErr),
            )
          ) {
            await removePendingDownload(contentId, scope);
            activeDownloadResumables.delete(key);
            activeDownloadEntries.delete(key);
            throw new Error('Download cancelled');
          }
          // pause failed (transfer already dead) — rebuild from checkpoint + downloadAsync
          await recreateFromCheckpoint();
        }
        await delayMs(AppState.currentState === 'active' ? 400 : 1200);
        await abortIfUserCancelled();
        continue;
      }

      await assertHttpResult(result);

      // We appended onto existing bytes but the host sent the whole file again —
      // the MP4 on disk is spliced. Bin it and transfer the video cleanly.
      if (RESUME_APPENDS_TO_FILE && attemptResumeBytes > 0 && !isPartialContentResult(result)) {
        if (restartsFromZero >= MAX_DOWNLOAD_RESTARTS) {
          activeDownloadResumables.delete(key);
          activeDownloadEntries.delete(key);
          throw new Error(
            'This video could not be saved correctly. Please try the download again.',
          );
        }
        await restartFromZero('server ignored the resume range');
        continue;
      }

      const file = await finalizeDownloadedFile(
        contentId,
        result.uri,
        title,
        entry.resumable.savable().url,
        scope,
        meta,
        onProgress,
        entry.lastProgress.bytesExpected,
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

      // A file that finished but failed verification cannot be repaired by resuming
      // the tail — the only fix is a clean transfer.
      if (isCorruptDownloadError(err)) {
        if (restartsFromZero < MAX_DOWNLOAD_RESTARTS) {
          await restartFromZero(message);
          continue;
        }
        activeDownloadResumables.delete(key);
        activeDownloadEntries.delete(key);
        await removePendingDownload(contentId, scope);
        throw new Error(
          'The saved video did not pass its integrity check. Please download it again.',
        );
      }

      const softInterrupt =
        /interrupt|network|abort|timed out|timeout|paused|background|socket|connection|connect(?:ion)? refused|failed to connect|unable to connect/i.test(
          message,
        );

      if (!softInterrupt) {
        activeDownloadResumables.delete(key);
        activeDownloadEntries.delete(key);
        throw err instanceof Error ? err : new Error(message);
      }
      if (attempts >= 12) {
        activeDownloadResumables.delete(key);
        activeDownloadEntries.delete(key);
        throw new Error(
          'The TV could not reach the lesson server. Check the TV internet connection and try again.',
        );
      }

      try {
        const pauseState = await entry.resumable.pauseAsync();
        if (isUserCancelledDownload(scope, contentId)) {
          await removePendingDownload(contentId, scope);
          activeDownloadResumables.delete(key);
          activeDownloadEntries.delete(key);
          throw new Error('Download cancelled');
        }
        await checkpointFromSavable(pauseState, entry.lastProgress.bytesWritten);
        pausedThisInstance = true;
        mode = 'resume';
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
        try {
          await recreateFromCheckpoint();
        } catch {
          /* continue — next loop may still recover */
        }
      }

      // Retry while screen is off — do not block until the user unlocks the phone.
      await delayMs(AppState.currentState === 'active' ? 800 : 1500);
      await abortIfUserCancelled();
    }
  }

  activeDownloadResumables.delete(key);
  activeDownloadEntries.delete(key);
  throw new Error('Download was interrupted - open the app again to finish saving.');
}

/**
 * Resume any OTT downloads that were interrupted (process kill, network blip, etc.).
 * Safe to call on app start and whenever the app returns to the foreground.
 * Pass `scope` to limit to one account; omit to resume every parked account-scoped job.
 */
export async function resumeParkedOttDownloads(
  scope?: OttOfflineStorageScope,
): Promise<void> {
  ensureOttDownloadLifecycle();
  if (scope && !requireAccountScope(scope)) return;

  const pending = await readPendingDownloads();
  const jobKeys = Object.keys(pending);
  if (!jobKeys.length) return;

  for (const storedKey of jobKeys) {
    const job = pending[storedKey];
    if (!job) continue;
    if (!requireAccountScope(job.scope)) continue;
    if (scope && String(job.scope) !== String(scope)) continue;
    const key = downloadJobKey(job.scope, job.contentId);
    if (storedKey !== key) {
      delete pending[storedKey];
      pending[key] = job;
      await writePendingDownloads(pending);
    }
    // Already downloading in this JS session — do not spawn a second transfer.
    if (activeDownloadEntries.has(key) || resumeSpawnInFlight.has(key)) continue;
    const { contentId } = job;

    if (isUserCancelledDownload(job.scope, contentId)) {
      await removePendingDownload(contentId, job.scope);
      continue;
    }

    // Read the finished index directly — getOfflineFile() refuses in-flight ids and
    // must not promote a partial .mp4 into a Play-ready row (that cleared pending early).
    const index = await readIndex(job.scope);
    const indexed = index[contentId];
    if (indexed) {
      const localUri =
        (await resolveRowLocalUri({ ...indexed, contentId }, job.scope)) || indexed.localUri;
      const diskBytes = localUri ? await bytesForUri(localUri) : 0;
      const expected = job.bytesExpected || 0;
      const complete =
        (job.percent || 0) >= 100 ||
        isLikelyCompleteOfflineBytes(diskBytes, expected || undefined);

      if (complete && !activeDownloadEntries.has(key)) {
        const pendingTitle = resolveOfflineDisplayTitle(job.title, contentId, '');
        if (pendingTitle && isOpaqueOfflineTitle(indexed.title, contentId)) {
          index[contentId] = {
            ...indexed,
            title: pendingTitle,
          };
          await writeIndex(index, job.scope);
          emitOttOfflineIndexChanged(job.scope);
        }
        await removePendingDownload(contentId, job.scope);
        continue;
      }

      // Incomplete "Play" row left by an older build — demote and keep downloading.
      delete index[contentId];
      await writeIndex(index, job.scope);
      emitOttOfflineIndexChanged(job.scope);
    }

    resumeSpawnInFlight.add(key);
    void (async () => {
      try {
        // Re-check after the async gap — foreground can race with an in-flight download.
        if (activeDownloadEntries.has(key)) return;

        const remountedFileUri = await remountWritableUri(job.fileUri);
        // Confirm the host really serves ranges before appending to the parked bytes.
        const resumeData = await resumeDataSafeToUse(
          contentId,
          job.scope,
          job.url,
          remountedFileUri,
          job.headers || {},
          await resolveBestResumeData(remountedFileUri, job.resumeData, job.bytesWritten),
        );
        const bytesWritten = resumeData
          ? Math.max(job.bytesWritten || 0, parseResumeBytes(resumeData))
          : 0;
        const bytesExpected = job.bytesExpected || 0;
        const initialProgress =
          bytesExpected > 0
            ? progressFromNative(bytesWritten, bytesExpected)
            : {
                percent: resumeData ? Math.max(job.percent || 0, bytesWritten > 0 ? 1 : 0) : 0,
                bytesWritten,
                bytesExpected,
              };
        if (remountedFileUri !== job.fileUri || resumeData !== job.resumeData) {
          job.fileUri = remountedFileUri;
          job.resumeData = resumeData;
          job.bytesWritten = bytesWritten;
          job.percent = initialProgress.percent;
          await upsertPendingDownload(job);
        }

        const onProgressTick = (next: OttDownloadProgress) => {
          const prev = activeDownloadEntries.get(key)?.lastProgress;
          const merged = publishDownloadProgress(
            key,
            contentId,
            job.scope,
            job.title,
            next,
          );
          if (progressUnchanged(prev, merged)) return;
          void (async () => {
            const nextResume = await resolveBestResumeData(
              remountedFileUri,
              undefined,
              merged.bytesWritten,
            );
            await upsertPendingDownload({
              ...job,
              fileUri: remountedFileUri,
              resumeData: nextResume,
              percent: merged.percent,
              bytesWritten: merged.bytesWritten,
              bytesExpected: merged.bytesExpected,
            });
          })();
        };

        const resumable = buildDownloadResumable(
          job.url,
          remountedFileUri,
          job.headers || {},
          resumeData,
          (progress) => {
            onProgressTick(
              progressFromNative(progress.totalBytesWritten, progress.totalBytesExpectedToWrite),
            );
          },
        );

        await new Promise<OfflineOttFile>((resolve, reject) => {
          const entry: ActiveDownloadEntry = {
            contentId,
            scope: job.scope,
            title: job.title,
            meta: job.meta,
            resumable,
            // Publishing happens in onProgressTick / handleNativeProgress — avoid double emit.
            onProgress: undefined,
            lastProgress: initialProgress,
            resolve,
            reject,
          };
          // Constructor already has resumeData — always downloadAsync ('fresh'), never resumeAsync.
          void runResumableUntilComplete(entry, 'fresh').then(resolve).catch(reject);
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
      } finally {
        resumeSpawnInFlight.delete(key);
      }
    })();
  }
}

/**
 * Install AppState hooks so downloads survive screen-off:
 * - Keep the native transfer running (do not pause when the screen locks).
 * - Checkpoint progress for crash recovery while backgrounded.
 * - Resume any interrupted/pending jobs when the app becomes active again.
 */
export function ensureOttDownloadLifecycle(): void {
  if (downloadLifecycleInstalled || Platform.OS === 'web') return;
  downloadLifecycleInstalled = true;

  AppState.addEventListener('change', (next: AppStateStatus) => {
    if (next === 'background' || next === 'inactive') {
      void checkpointActiveDownloadsForBackground();
      return;
    }
    if (next === 'active') {
      // Re-broadcast live % so Downloads / detail UIs restore after screen-off.
      broadcastActiveDownloadProgress();
      // Resume every parked account-scoped job (no scope filter).
      void resumeParkedOttDownloads().then(() => {
        broadcastActiveDownloadProgress();
      });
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

  const displayTitle = resolveOfflineDisplayTitle(title, contentId, 'Video');
  const dir = await ensureOttOfflineDir();
  const dest = `${dir}${expectedOfflineFileName(scope, contentId)}`;
  const jobKey = downloadJobKey(scope, contentId);

  // New user-started download — allow retries even if they cancelled this id earlier.
  clearUserCancelledDownload(scope, contentId);

  const pendingMap = await readPendingDownloads();
  const parked = pendingMap[jobKey];

  // Prefer index read over getOfflineFile — that helper returns null while a job is parked.
  {
    const index = await readIndex(scope);
    const indexed = index[contentId];
    if (indexed) {
      const localUri =
        (await resolveRowLocalUri({ ...indexed, contentId }, scope)) || indexed.localUri;
      const onDisk = localUri ? await bytesForUri(localUri) : 0;
      const expected = parked?.bytesExpected || 0;
      const complete = parked
        ? (parked.percent || 0) >= 100 ||
          isLikelyCompleteOfflineBytes(onDisk, expected || undefined)
        : isLikelyCompleteOfflineBytes(onDisk);

      if (parked && !complete) {
        delete index[contentId];
        await writeIndex(index, scope);
        emitOttOfflineIndexChanged(scope);
      } else if (complete && !activeDownloadEntries.has(jobKey)) {
        if (displayTitle !== 'Video' && isOpaqueOfflineTitle(indexed.title, contentId)) {
          index[contentId] = { ...indexed, title: displayTitle };
          await writeIndex(index, scope);
          emitOttOfflineIndexChanged(scope);
          if (parked) await removePendingDownload(contentId, scope);
          return index[contentId];
        }
        if (parked) await removePendingDownload(contentId, scope);
        return {
          ...indexed,
          contentId,
          localUri: localUri || indexed.localUri,
          title: resolveOfflineDisplayTitle(indexed.title, contentId, 'Video'),
        };
      }
    }
  }

  if (activeDownloadEntries.has(jobKey)) {
    throw new Error('This video is already downloading');
  }

  const token = await getToken();
  const proxyHasToken = trimmed.includes('token=');
  const headers: Record<string, string> =
    token && !proxyHasToken ? { Authorization: `Bearer ${token}` } : {};

  const startUrl = parked?.url || trimmed;
  const startDest = await remountWritableUri(parked?.fileUri || dest);
  const startHeaders: Record<string, string> =
    parked?.headers && Object.keys(parked.headers).length ? parked.headers : headers;
  // Confirm the host really serves ranges before appending to a parked partial —
  // a full body on top of existing bytes silently splices the MP4.
  const resumeData = await resumeDataSafeToUse(
    contentId,
    scope,
    startUrl,
    startDest,
    startHeaders,
    await resolveBestResumeData(startDest, parked?.resumeData, parked?.bytesWritten),
  );
  const diskBytes = parseResumeBytes(resumeData);
  const bytesWritten = resumeData ? Math.max(diskBytes, parked?.bytesWritten || 0) : 0;
  const bytesExpected = parked?.bytesExpected || 0;
  const initialProgress =
    bytesExpected > 0
      ? progressFromNative(bytesWritten, bytesExpected)
      : {
          percent: resumeData ? Math.max(parked?.percent || 0, bytesWritten > 0 ? 1 : 0) : 0,
          bytesWritten,
          bytesExpected,
        };

  const trackProgress = (next: OttDownloadProgress) => {
    if (isUserCancelledDownload(scope, contentId)) return;
    publishDownloadProgress(jobKey, contentId, scope, displayTitle, next, onProgress);
  };

  trackProgress(initialProgress);

  await upsertPendingDownload({
    contentId,
    scope,
    title: displayTitle,
    url: startUrl,
    fileUri: startDest,
    headers: startHeaders,
    resumeData,
    meta,
    percent: initialProgress.percent,
    bytesWritten: initialProgress.bytesWritten,
    bytesExpected: initialProgress.bytesExpected,
  });

  const downloadResumable = buildDownloadResumable(
    startUrl,
    startDest,
    startHeaders,
    resumeData,
    (progress) => {
      if (isUserCancelledDownload(scope, contentId)) return;
      const next = progressFromNative(
        progress.totalBytesWritten,
        progress.totalBytesExpectedToWrite,
      );
      const prev = activeDownloadEntries.get(jobKey)?.lastProgress;
      const merged = publishDownloadProgress(
        jobKey,
        contentId,
        scope,
        displayTitle,
        next,
        onProgress,
      );
      if (progressUnchanged(prev, merged)) return;
      void (async () => {
        const nextResume = await resolveBestResumeData(
          startDest,
          undefined,
          merged.bytesWritten,
        );
        await upsertPendingDownload({
          contentId,
          scope,
          title: displayTitle,
          url: startUrl,
          fileUri: startDest,
          headers: startHeaders,
          resumeData: nextResume,
          meta,
          percent: merged.percent,
          bytesWritten: merged.bytesWritten,
          bytesExpected: merged.bytesExpected,
        });
      })();
    },
  );

  return new Promise<OfflineOttFile>((resolve, reject) => {
    const entry: ActiveDownloadEntry = {
      contentId,
      scope,
      title: displayTitle,
      meta,
      resumable: downloadResumable,
      // Raw UI callback — runResumableUntilComplete publishes via publishDownloadProgress.
      onProgress,
      lastProgress: initialProgress,
      resolve,
      reject,
    };
    // Always downloadAsync for a newly constructed resumable (resumeData is in the constructor).
    void runResumableUntilComplete(entry, 'fresh')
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
          const fileUri = await remountWritableUri(savable.fileUri);
          const nextResume = await resolveBestResumeData(
            fileUri,
            savable.resumeData,
            entry.lastProgress.bytesWritten,
          );
          await upsertPendingDownload({
            contentId,
            scope,
            title: displayTitle,
            url: savable.url,
            fileUri,
            headers: (savable.options?.headers as Record<string, string>) || startHeaders,
            resumeData: nextResume,
            meta,
            percent: entry.lastProgress.percent,
            bytesWritten: entry.lastProgress.bytesWritten,
            bytesExpected: entry.lastProgress.bytesExpected,
          });
        } catch {
          /* ignore */
        }
        emitOttDownloadProgress({
          contentId,
          scope,
          title: displayTitle,
          percent: entry.lastProgress.percent,
          bytesWritten: entry.lastProgress.bytesWritten,
          bytesExpected: entry.lastProgress.bytesExpected,
          status: 'error',
        });
        reject(err instanceof Error ? err : new Error(String(err)));
      });
  });
}

/**
 * Structural check for a file already sitting in the library.
 *
 * Downloads taken before ranged resumes were fixed can be spliced (`partial head +
 * whole file`): they open and play, then glitch and mis-seek past the splice. There
 * is no repairing that in the player, so drop the row and let the user pull a clean
 * copy. Returns true when a damaged file was removed.
 */
export async function dropOfflineOttIfCorrupt(
  contentId: string,
  scope: OttOfflineStorageScope = 'student',
): Promise<boolean> {
  if (!requireAccountScope(scope)) return false;
  const index = await readIndex(scope);
  const row = index[contentId];
  if (!row) return false;

  const localUri = (await resolveRowLocalUri(row, scope)) || row.localUri;
  if (!localUri) return false;

  const integrity = await verifyMp4File(localUri);
  if (integrity.ok) return false;

  console.warn(`[ott-offline] removing damaged download "${row.title}" — ${integrity.reason}`);
  await removeOfflineOtt(contentId, scope);
  return true;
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
  if (row.subtitleLocalUri) {
    await FileSystem.deleteAsync(row.subtitleLocalUri, { idempotent: true }).catch(() => {});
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
