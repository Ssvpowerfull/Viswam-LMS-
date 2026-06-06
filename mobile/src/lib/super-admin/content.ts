import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { API_BASE_URL, getToken } from '@/src/lib/api';
import { saFetch } from './fetch';

export const MAX_CONTENT_UPLOAD_BYTES = 10 * 1024 * 1024 * 1024;

export type UploadProgress = {
  totalBytes: number;
  sentBytes: number;
};

function uploadApiHint(): string {
  if (
    API_BASE_URL.includes('localhost') ||
    API_BASE_URL.includes('127.0.0.1') ||
    /192\.168\.\d+\.\d+/.test(API_BASE_URL)
  ) {
    return ' Check that the backend is running and EXPO_PUBLIC_API_URL uses your PC LAN IP.';
  }
  return '';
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
    return { message: json.message || 'Upload failed — server did not return a file URL' };
  }
  return { fileUrl: json.fileUrl, message: json.message };
}

export type ChannelContent = {
  _id: string;
  title?: string;
  type?: string;
  contentChannel?: string;
  fileUrl?: string;
  classNumber?: string;
  productCode?: string;
  subject?: string | { _id?: string; name?: string };
};

export async function fetchChannelContent(
  channel: 'ott' | 'learning_path',
  productCode?: string,
): Promise<ChannelContent[]> {
  const q = new URLSearchParams({ channel });
  if (productCode) q.set('productCode', productCode);
  const res = await saFetch<ChannelContent[]>(
    `/api/super-admin/curriculum/channel-content?${q}`,
  );
  return res.ok && Array.isArray(res.data) ? res.data : [];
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
  const url =
    `${API_BASE_URL}/api/super-admin/content/upload-file?contentType=${encodeURIComponent(contentType)}`;

  try {
    const info = await FileSystem.getInfoAsync(uri, { size: true });
    const bytes = 'size' in info && typeof info.size === 'number' ? info.size : 0;
    if (bytes > MAX_CONTENT_UPLOAD_BYTES) {
      return {
        message: `File is too large (${Math.round(bytes / (1024 * 1024))} MB). Maximum is 10 GB.`,
      };
    }

    if (Platform.OS === 'web') {
      const fd = new FormData();
      fd.append('file', { uri, name, type: mimeType } as unknown as Blob);
      fd.append('contentType', contentType);
      const res = await fetch(url, {
        method: 'POST',
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: fd,
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) {
        return { message: (json as { message?: string }).message || 'Upload failed' };
      }
      return {
        fileUrl: (json as { fileUrl?: string }).fileUrl,
        message: (json as { message?: string }).message,
      };
    }

    const uploadOptions: FileSystem.FileSystemUploadOptions = {
      httpMethod: 'POST',
      uploadType: FileSystem.FileSystemUploadType.MULTIPART,
      fieldName: 'file',
      mimeType: mimeType || 'application/octet-stream',
      parameters: { contentType },
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    };

    const result = opts?.onProgress
      ? await FileSystem.createUploadTask(url, uri, uploadOptions, (data) => {
          opts.onProgress?.({
            totalBytes: data.totalBytesExpectedToSend,
            sentBytes: data.totalBytesSent,
          });
        }).uploadAsync()
      : await FileSystem.uploadAsync(url, uri, uploadOptions);

    if (!result) {
      return { message: 'Upload failed — no response from server' };
    }
    return parseUploadResponse(result.body, result.status);
  } catch (err) {
    const base = err instanceof Error ? err.message : 'Network request failed';
    return { message: base + uploadApiHint() };
  }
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
