import { API_BASE_URL, getToken } from '@/src/lib/api';
import { saFetch } from './fetch';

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
): Promise<{ fileUrl?: string; message?: string }> {
  const token = await getToken();
  const fd = new FormData();
  fd.append('file', { uri, name, type: mimeType } as unknown as Blob);
  fd.append('contentType', contentType);
  const res = await fetch(
    `${API_BASE_URL}/api/super-admin/content/upload-file?contentType=${encodeURIComponent(contentType)}`,
    {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { message: json.message || 'Upload failed' };
  return { fileUrl: json.fileUrl, message: json.message };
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
