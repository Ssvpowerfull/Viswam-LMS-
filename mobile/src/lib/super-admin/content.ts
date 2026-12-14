import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { API_BASE_URL, getToken, resolveUploadApiBaseUrl, unwrapApiRows } from '@/src/lib/api';
import { saFetch } from './fetch';

export const MAX_CONTENT_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024;
const UPLOAD_MAX_ATTEMPTS = 3;
const UPLOAD_RETRY_DELAY_MS = 2500;

export type UploadProgress = {
  totalBytes: number;
  sentBytes: number;
};

function uploadApiHint(): string {
  const base = resolveUploadApiBaseUrl();
  if (
    base.includes('localhost') ||
    base.includes('127.0.0.1') ||
    /192\.168\.\d+\.\d+/.test(base)
  ) {
    return ' Check that the backend is running on your PC (same Wi‑Fi as the phone).';
  }
  return ' Use stable Wi‑Fi and keep the app open until upload finishes.';
}

function isRetryableUploadError(message: string): boolean {
  const m = message.toLowerCase();
  return (
    m.includes('network') ||
    m.includes('timeout') ||
    m.includes('timed out') ||
    m.includes('connection') ||
    m.includes('socket') ||
    m.includes('abort') ||
    m.includes('failed to connect') ||
    m.includes('no response')
  );
}

function formatUploadBytes(bytes: number): string {
  if (bytes <= 0) return '';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1024) return `${(mb / 1024).toFixed(1)} GB`;
  return `${Math.max(1, Math.round(mb))} MB`;
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

/** Android document picker often returns content:// URIs that FileSystem upload cannot read. */
function nativeUriNeedsFormDataUpload(uri: string): boolean {
  const u = String(uri || '').trim();
  return (
    u.startsWith('content://') ||
    u.startsWith('/document/') ||
    (!u.startsWith('file://') && Platform.OS !== 'web')
  );
}

function shouldAppendUploadHint(message: string): boolean {
  const m = message.toLowerCase();
  if (
    m.includes('directory') ||
    m.includes('document/') ||
    m.includes('filesystem') ||
    m.includes('uploadtask')
  ) {
    return false;
  }
  return isRetryableUploadError(message);
}

async function uploadViaMultipartFormData(
  url: string,
  uri: string,
  name: string,
  mimeType: string,
  contentType: string,
  token: string | null,
  onProgress?: (progress: UploadProgress) => void,
): Promise<{ fileUrl?: string; message?: string }> {
  return new Promise((resolve) => {
    const xhr = new XMLHttpRequest();
    const fd = new FormData();
    fd.append('file', {
      uri,
      name: name || 'upload.bin',
      type: mimeType || 'application/octet-stream',
    } as unknown as Blob);
    fd.append('contentType', contentType);

    xhr.open('POST', url);
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (event) => {
      if (!onProgress) return;
      onProgress({
        totalBytes: event.lengthComputable ? event.total : 0,
        sentBytes: event.loaded,
      });
    };

    xhr.onload = () => {
      resolve(parseUploadResponse(xhr.responseText || '', xhr.status));
    };
    xhr.onerror = () => {
      resolve({ message: 'Upload failed - network error' });
    };
    xhr.onabort = () => {
      resolve({ message: 'Upload cancelled' });
    };

    try {
      xhr.send(fd);
    } catch (err) {
      resolve({
        message: err instanceof Error ? err.message : 'Upload failed - could not send file',
      });
    }
  });
}

async function prepareFileUriForUpload(
  uri: string,
  name: string,
): Promise<string> {
  if (!nativeUriNeedsFormDataUpload(uri)) return uri;
  const safeName = (name || 'upload.bin').trim().replace(/[^a-zA-Z0-9._-]/g, '_') || 'upload.bin';
  const dest = `${FileSystem.cacheDirectory}ott-upload-${Date.now()}-${safeName}`;
  await FileSystem.copyAsync({ from: uri, to: dest });
  return dest;
}

function parseUploadResponse(body: string, status: number): { fileUrl?: string; message?: string } {
  const json = (() => {
    try {
      return JSON.parse(body || '{}') as { fileUrl?: string; message?: string };
    } catch {
      return {};
    }
  })();
  if (status < 200 || status >= 300) {
    return { message: json.message || `Upload failed (${status})` };
  }
  if (!json.fileUrl) {
    return { message: json.message || 'Upload failed - server did not return a file URL' };
  }
  return { fileUrl: json.fileUrl, message: json.message };
}

export type ChannelContent = {
  _id: string;
  title?: string;
  chapter?: string;
  type?: string;
  contentChannel?: string;
  fileUrl?: string;
  downloadUrl?: string;
  streamVideoId?: string;
  fileUrls?: string[];
  classNumber?: string;
  productCode?: string;
  subject?: string | { _id?: string; name?: string; classNumber?: string; productCode?: string };
  catalogOrder?: number;
  createdAt?: string;
  topic?: string;
  pathTopicFolderId?: string;
};

/** Prefer uploaded file path for inline preview (parity with web EduOTT player). */
export function getOttCatalogMediaSource(item: {
  fileUrl?: string;
  downloadUrl?: string;
  fileUrls?: string[];
}): string {
  const fromArray =
    Array.isArray(item.fileUrls) && item.fileUrls.length
      ? String(item.fileUrls[0] || '').trim()
      : '';
  return (item.fileUrl || fromArray || item.downloadUrl || '').trim();
}

export function hasOttCatalogPlayableSource(item: {
  fileUrl?: string;
  downloadUrl?: string;
  fileUrls?: string[];
  streamVideoId?: string;
}): boolean {
  return Boolean(getOttCatalogMediaSource(item) || String(item.streamVideoId || '').trim());
}

export type OttCatalogPreviewPayload =
  | {
      mode: 'stream';
      title: string;
      contentId: string;
      playbackUrl: string;
      hlsUrl?: string | null;
      mp4Url?: string | null;
      mp4Urls?: string[] | null;
      nativePlaybackUrl?: string | null;
      playbackUris?: string[];
      streamVideoId?: string;
    }
  | {
      mode: 'file';
      title: string;
      contentId: string;
      fileUrl: string;
      downloadUrl: string;
      playbackSource: string;
    };

export async function fetchOttCatalogPreview(contentId: string): Promise<{
  ok: boolean;
  data?: OttCatalogPreviewPayload;
  message?: string;
  code?: string;
}> {
  const res = await saFetch<OttCatalogPreviewPayload>(
    `/api/super-admin/ott/content/${encodeURIComponent(contentId)}/preview`,
  );
  return {
    ok: res.ok && !!res.data,
    data: res.data,
    message: res.message,
    code: res.code,
  };
}

export async function fetchChannelContent(
  channel: 'ott' | 'learning_path' | 'curriculum',
  productCode?: string,
): Promise<{ rows: ChannelContent[]; error?: string }> {
  const q = new URLSearchParams({ channel });
  if (productCode) q.set('productCode', productCode);
  const res = await saFetch(`/api/super-admin/curriculum/channel-content?${q}`);
  if (!res.ok) {
    const message =
      String(res.message || '').trim() ||
      `Could not load ${channel} catalog (${res.status})`;
    console.warn('[fetchChannelContent]', channel, message);
    return { rows: [], error: message };
  }
  return {
    rows: unwrapApiRows<ChannelContent>(res.data).map((row) => ({
      ...row,
      _id: String(row._id || ''),
      pathTopicFolderId: row.pathTopicFolderId ? String(row.pathTopicFolderId) : undefined,
    })),
  };
}

export async function fetchSubjectContent(
  subjectId: string,
): Promise<ChannelContent[]> {
  const res = await saFetch<ChannelContent[]>(
    `/api/super-admin/content?subject=${encodeURIComponent(subjectId)}&includeInactive=true`,
  );
  return res.ok && Array.isArray(res.data) ? res.data : [];
}

export async function uploadContentFile(
  uri: string,
  name: string,
  mimeType: string,
  contentType: string,
  opts?: { onProgress?: (progress: UploadProgress) => void },
): Promise<{ fileUrl?: string; message?: string }> {
  const token = await getToken();
  const uploadBase = resolveUploadApiBaseUrl();
  const url =
    `${uploadBase}/api/super-admin/content/upload-file?contentType=${encodeURIComponent(contentType)}`;

  let bytes = 0;
  try {
    const info = await FileSystem.getInfoAsync(uri);
    bytes = info.exists && 'size' in info && typeof info.size === 'number' ? info.size : 0;
  } catch {
    bytes = 0;
  }

  if (bytes > MAX_CONTENT_UPLOAD_BYTES) {
    return {
      message: `File is too large (${formatUploadBytes(bytes)}). Maximum is 10 GB.`,
    };
  }

  const uploadOnce = async (): Promise<{ fileUrl?: string; message?: string }> => {
    try {
      if (Platform.OS === 'web' || nativeUriNeedsFormDataUpload(uri)) {
        return uploadViaMultipartFormData(
          url,
          uri,
          name,
          mimeType,
          contentType,
          token,
          opts?.onProgress,
        );
      }

      const uploadOptions: FileSystem.FileSystemUploadOptions = {
        httpMethod: 'POST',
        uploadType: FileSystem.FileSystemUploadType.MULTIPART,
        fieldName: 'file',
        mimeType: mimeType || 'application/octet-stream',
        parameters: { contentType },
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      };

      const result = await FileSystem.createUploadTask(url, uri, uploadOptions, (data) => {
        opts?.onProgress?.({
          totalBytes: data.totalBytesExpectedToSend,
          sentBytes: data.totalBytesSent,
        });
      }).uploadAsync();

      if (!result) {
        return { message: 'Upload failed - no response from server' };
      }
      return parseUploadResponse(result.body, result.status);
    } catch (err) {
      const base = err instanceof Error ? err.message : 'Network request failed';
      if (nativeUriNeedsFormDataUpload(uri)) {
        try {
          const cachedUri = await prepareFileUriForUpload(uri, name);
          const uploadOptions: FileSystem.FileSystemUploadOptions = {
            httpMethod: 'POST',
            uploadType: FileSystem.FileSystemUploadType.MULTIPART,
            fieldName: 'file',
            mimeType: mimeType || 'application/octet-stream',
            parameters: { contentType },
            headers: token ? { Authorization: `Bearer ${token}` } : {},
          };
          const result = await FileSystem.createUploadTask(
            url,
            cachedUri,
            uploadOptions,
            (data) => {
              opts?.onProgress?.({
                totalBytes: data.totalBytesExpectedToSend,
                sentBytes: data.totalBytesSent,
              });
            },
          ).uploadAsync();
          if (!result) {
            return { message: 'Upload failed - no response from server' };
          }
          return parseUploadResponse(result.body, result.status);
        } catch (copyErr) {
          const copyMsg = copyErr instanceof Error ? copyErr.message : base;
          return { message: copyMsg };
        }
      }
      return { message: base };
    }
  };

  let lastMessage = 'Upload failed';
  for (let attempt = 1; attempt <= UPLOAD_MAX_ATTEMPTS; attempt += 1) {
    const result = await uploadOnce();
    if (result.fileUrl) return result;
    lastMessage = result.message || lastMessage;
    if (attempt < UPLOAD_MAX_ATTEMPTS && isRetryableUploadError(lastMessage)) {
      opts?.onProgress?.({ totalBytes: bytes, sentBytes: 0 });
      await sleep(UPLOAD_RETRY_DELAY_MS * attempt);
      continue;
    }
    break;
  }

  return { message: lastMessage + (shouldAppendUploadHint(lastMessage) ? uploadApiHint() : '') };
}

export async function createContent(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  message?: string;
}> {
  const res = await saFetch('/api/super-admin/content', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function updateContent(
  id: string,
  payload: Record<string, unknown>,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/content/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function createChannelContent(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  message?: string;
}> {
  const res = await saFetch('/api/super-admin/curriculum/channel-content', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function updateChannelContent(
  id: string,
  payload: {
    title?: string;
    chapter?: string;
    subjectId?: string;
    classNumber?: string;
    productCode?: string;
    pathTopicFolderId?: string;
    catalogOrder?: number;
  },
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/curriculum/channel-content/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function reorderChannelContent(
  orderedIds: string[],
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch('/api/super-admin/curriculum/channel-content/reorder', {
    method: 'PUT',
    body: JSON.stringify({ orderedIds }),
  });
  return { ok: res.ok, message: res.message };
}

export async function assignContentToTopic(
  contentId: string,
  payload: {
    productCode: string;
    pathTopicFolderId: string;
    catalogOrder?: number;
  },
): Promise<{ ok: boolean; message?: string }> {
  return updateChannelContent(contentId, payload);
}

export async function unassignContentFromTopicFolder(
  contentId: string,
): Promise<{ ok: boolean; message?: string }> {
  return updateChannelContent(contentId, { pathTopicFolderId: '' });
}

export async function deleteChannelContent(id: string): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/curriculum/channel-content/${id}`, {
    method: 'DELETE',
  });
  return { ok: res.ok, message: res.message };
}

export async function deleteContent(id: string): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/content/${id}`, { method: 'DELETE' });
  return { ok: res.ok, message: res.message };
}

export async function addLearningPathYoutube(payload: {
  productCode: string;
  subjectId: string;
  classNumber: string;
  title: string;
  fileUrl: string;
}): Promise<{ ok: boolean; message?: string }> {
  return createChannelContent({
    contentChannel: 'learning_path',
    ...payload,
  });
}
