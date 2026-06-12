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
};

type Index = Record<string, OfflineOttFile>;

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
  const base = FileSystem.documentDirectory || FileSystem.cacheDirectory || '';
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
  const index = await readIndex(scope);
  const row = index[contentId];
  if (!row?.localUri) return null;
  const info = await FileSystem.getInfoAsync(row.localUri);
  if (!info.exists) return null;
  return row;
}

export async function listOfflineFiles(
  scope: OttOfflineStorageScope = 'student',
): Promise<OfflineOttFile[]> {
  const index = await readIndex(scope);
  const valid: OfflineOttFile[] = [];
  let pruned = false;
  for (const [contentId, row] of Object.entries(index)) {
    if (!row?.localUri) {
      delete index[contentId];
      pruned = true;
      continue;
    }
    const info = await FileSystem.getInfoAsync(row.localUri);
    if (info.exists) {
      valid.push(row);
    } else {
      delete index[contentId];
      pruned = true;
    }
  }
  if (pruned) {
    await writeIndex(index, scope);
  }
  return valid.sort((a, b) => b.downloadedAt.localeCompare(a.downloadedAt));
}

export type OttDownloadProgress = {
  percent: number;
  bytesWritten: number;
  bytesExpected: number;
};

/** Save remote URL to app storage — use absolute http(s) URLs (often LMS content-download proxy). */
export async function downloadOttToDevice(
  contentId: string,
  remoteUrl: string,
  title: string,
  scope: OttOfflineStorageScope = 'student',
  onProgress?: (progress: OttDownloadProgress) => void,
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

  const result = await downloadResumable.downloadAsync();
  if (!result) {
    throw new Error('Download was interrupted');
  }

  if (result.status < 200 || result.status >= 300) {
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
  };

  const index = await readIndex(scope);
  index[contentId] = row;
  await writeIndex(index, scope);
  return row;
}

/** Normalize local path for expo-av on Android (file:// prefix). */
export function toPlaybackUri(localUri: string): string {
  const trimmed = localUri.trim();
  if (!trimmed) return trimmed;
  if (trimmed.startsWith('file://')) return trimmed;
  if (trimmed.startsWith('/')) return `file://${trimmed}`;
  return trimmed;
}

export async function removeOfflineOtt(
  contentId: string,
  scope: OttOfflineStorageScope = 'student',
): Promise<boolean> {
  const index = await readIndex(scope);
  const row = index[contentId];
  if (!row) return false;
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
  await writeIndex(index, scope);
  return true;
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
