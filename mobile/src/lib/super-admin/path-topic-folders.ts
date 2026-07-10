import { saFetch } from '@/src/lib/super-admin/fetch';

export type PathTopicFolder = {
  _id: string;
  productCode: string;
  name: string;
  parentFolderId?: string | null;
  sortOrder?: number;
};

export async function fetchPathTopicFolders(productCode?: string): Promise<PathTopicFolder[]> {
  const q = productCode ? `?productCode=${encodeURIComponent(productCode)}` : '';
  const res = await saFetch(`/api/super-admin/path-topic-folders${q}`);
  if (!res.ok) return [];
  return Array.isArray(res.data) ? (res.data as PathTopicFolder[]) : [];
}

export async function createPathTopicFolder(payload: {
  productCode: string;
  name: string;
  parentFolderId?: string | null;
}): Promise<{ ok: boolean; data?: PathTopicFolder; message?: string }> {
  const res = await saFetch('/api/super-admin/path-topic-folders', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const detail =
      res.message ||
      (res.status === 404
        ? 'Paths folders API is not available on this server — restart or update the backend.'
        : `Request failed (${res.status})`);
    return { ok: false, message: detail };
  }
  return {
    ok: true,
    data: res.data as PathTopicFolder | undefined,
    message: res.message,
  };
}

export async function updatePathTopicFolder(
  id: string,
  payload: { name?: string; sortOrder?: number },
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/path-topic-folders/${encodeURIComponent(id)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function deletePathTopicFolder(id: string): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/path-topic-folders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return { ok: res.ok, message: res.message };
}

export async function reorderPathTopicFolders(
  orderedIds: string[],
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch('/api/super-admin/path-topic-folders/reorder', {
    method: 'PUT',
    body: JSON.stringify({ orderedIds }),
  });
  return { ok: res.ok, message: res.message };
}
