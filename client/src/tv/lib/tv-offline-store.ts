/** Packaged TV offline OTT — videos stored in IndexedDB on the TV device. */
import type { TvOttRole } from './tv-ott';

const DB_NAME = 'skillhour-tv-ott-v1';
const STORE = 'videos';

export type TvOfflineRecord = {
  contentId: string;
  title: string;
  bytes: number;
  downloadedAt: string;
  role: TvOttRole;
};

type StoredRow = TvOfflineRecord & { blob: Blob };

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'contentId' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open failed'));
  });
}

function run<T>(mode: IDBTransactionMode, fn: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const store = tx.objectStore(STORE);
        const request = fn(store);
        request.onsuccess = () => resolve(request.result as T);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'));
      }),
  );
}

export async function listTvOfflineVideos(role: TvOttRole): Promise<TvOfflineRecord[]> {
  const rows = await run<StoredRow[]>('readonly', (s) => s.getAll());
  return rows
    .filter((r) => r.role === role)
    .map(({ blob: _b, ...meta }) => meta)
    .sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
}

export async function hasTvOfflineVideo(contentId: string, role: TvOttRole): Promise<boolean> {
  const row = await getTvOfflineRow(contentId);
  return Boolean(row && row.role === role);
}

async function getTvOfflineRow(contentId: string): Promise<StoredRow | null> {
  const row = await run<StoredRow | undefined>('readonly', (s) => s.get(contentId));
  return row ?? null;
}

export async function getTvOfflinePlaybackUrl(
  contentId: string,
  role: TvOttRole,
): Promise<{ url: string; title: string } | null> {
  const row = await getTvOfflineRow(contentId);
  if (!row || row.role !== role || !row.blob?.size) return null;
  return { url: URL.createObjectURL(row.blob), title: row.title };
}

export function revokeTvPlaybackUrl(url: string) {
  if (url.startsWith('blob:')) URL.revokeObjectURL(url);
}

export async function deleteTvOfflineVideo(contentId: string): Promise<void> {
  await run('readwrite', (s) => s.delete(contentId));
}

export type TvDownloadProgress = {
  percent: number;
  bytesWritten: number;
  bytesExpected: number;
};

/** Download MP4 to TV internal storage (IndexedDB). */
export async function downloadTvOttToDevice(
  contentId: string,
  remoteUrl: string,
  title: string,
  role: TvOttRole,
  onProgress?: (p: TvDownloadProgress) => void,
): Promise<TvOfflineRecord> {
  const trimmed = remoteUrl?.trim();
  if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://')) {
    throw new Error('Invalid download URL');
  }

  const existing = await getTvOfflineRow(contentId);
  if (existing && existing.role === role && existing.blob?.size) {
    const { blob: _b, ...meta } = existing;
    return meta;
  }

  const token = localStorage.getItem('authToken') || '';
  const proxyHasToken = trimmed.includes('token=');
  const headers: HeadersInit = proxyHasToken ? {} : { Authorization: `Bearer ${token}` };

  onProgress?.({ percent: 0, bytesWritten: 0, bytesExpected: 0 });

  const res = await fetch(trimmed, { headers });
  if (!res.ok) {
    if (res.status === 404) throw new Error('Video file missing on server.');
    throw new Error(`Download failed (HTTP ${res.status})`);
  }

  const total = Number(res.headers.get('content-length')) || 0;
  const reader = res.body?.getReader();
  if (!reader) {
    const blob = await res.blob();
    if (!blob.size) throw new Error('Downloaded file is empty');
    return saveRow(contentId, title, role, blob, onProgress);
  }

  const chunks: Uint8Array[] = [];
  let received = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    received += value.length;
    const percent = total > 0 ? Math.min(100, Math.round((received / total) * 100)) : 0;
    onProgress?.({ percent, bytesWritten: received, bytesExpected: total });
  }

  const blob = new Blob(chunks, { type: 'video/mp4' });
  if (!blob.size) throw new Error('Downloaded file is empty');
  return saveRow(contentId, title, role, blob, onProgress);
}

async function saveRow(
  contentId: string,
  title: string,
  role: TvOttRole,
  blob: Blob,
  onProgress?: (p: TvDownloadProgress) => void,
): Promise<TvOfflineRecord> {
  const meta: TvOfflineRecord = {
    contentId,
    title,
    bytes: blob.size,
    downloadedAt: new Date().toISOString(),
    role,
  };
  await run('readwrite', (s) => s.put({ ...meta, blob }));
  onProgress?.({ percent: 100, bytesWritten: blob.size, bytesExpected: blob.size });
  return meta;
}

export async function getTvOfflineStorageStats(role: TvOttRole): Promise<{ count: number; bytes: number }> {
  const list = await listTvOfflineVideos(role);
  return {
    count: list.length,
    bytes: list.reduce((sum, r) => sum + r.bytes, 0),
  };
}
