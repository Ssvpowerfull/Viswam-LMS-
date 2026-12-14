import { loadFailed } from '@/src/lib/http-error';
import { saFetch } from '@/src/lib/super-admin/fetch';
import {
  hydrateAllPathTopicFoldersCache,
  peekAllPathTopicFoldersCache,
  persistAllPathTopicFoldersCache,
} from '@/src/lib/super-admin/path-topic-folders-cache';

export type PathTopicFolder = {
  _id: string;
  productCode: string;
  name: string;
  parentFolderId?: string | null;
  sortOrder?: number;
  isActive?: boolean;
};

/** Coerce API / state values to a folder array (avoids .filter crashes on bad payloads). */
export function normalizePathTopicFolders(value: unknown): PathTopicFolder[] {
  let raw: unknown[] = [];
  if (Array.isArray(value)) raw = value;
  else if (value && typeof value === 'object') {
    const nested = (value as { data?: unknown }).data;
    if (Array.isArray(nested)) raw = nested;
  }
  return raw
    .map((row): PathTopicFolder | null => {
      if (!row || typeof row !== 'object') return null;
      const folder = row as PathTopicFolder & {
        _id?: unknown;
        productCode?: unknown;
        name?: unknown;
        parentFolderId?: unknown;
      };
      const id = String(folder._id || '').trim();
      const name = String(folder.name || '').trim();
      const productCode = String(folder.productCode || '').trim();
      if (!id || !name) return null;
      const parentRaw = folder.parentFolderId;
      const parentFolderId =
        parentRaw == null || parentRaw === ''
          ? null
          : typeof parentRaw === 'object' && parentRaw !== null && '_id' in parentRaw
            ? String((parentRaw as { _id?: unknown })._id || '').trim() || null
            : String(parentRaw).trim() || null;
      return {
        _id: id,
        name,
        productCode,
        parentFolderId,
        sortOrder: typeof folder.sortOrder === 'number' ? folder.sortOrder : undefined,
        isActive: folder.isActive === false ? false : true,
      };
    })
    .filter((folder): folder is PathTopicFolder => Boolean(folder));
}

export async function fetchPathTopicFolders(
  productCode?: string,
  options?: { includeInactive?: boolean },
): Promise<PathTopicFolder[]> {
  const params = new URLSearchParams();
  if (productCode) params.set('productCode', productCode);
  if (options?.includeInactive) params.set('includeInactive', '1');
  const q = params.toString() ? `?${params.toString()}` : '';
  const res = await saFetch(`/api/super-admin/path-topic-folders${q}`);
  // a failed read must not look like an empty hierarchy (HUI-071)
  if (!res.ok) throw loadFailed(res, 'folders');
  const rows = normalizePathTopicFolders(res.data);
  if (rows.length && !productCode) persistAllPathTopicFoldersCache(rows);
  return rows;
}

/** Cached load for Super Admin Paths - all products, including inactive folders. */
export async function loadAllPathTopicFolders(opts?: {
  refresh?: boolean;
  includeInactive?: boolean;
}): Promise<PathTopicFolder[]> {
  const includeInactive = opts?.includeInactive !== false;
  if (!opts?.refresh) {
    const warm =
      peekAllPathTopicFoldersCache() ?? (await hydrateAllPathTopicFoldersCache());
    if (warm?.length) {
      void fetchPathTopicFolders(undefined, { includeInactive })
        .then((rows) => {
          if (rows.length) persistAllPathTopicFoldersCache(rows);
        })
        // background warm-up only: the cached folders are already returned
        .catch(() => undefined);
      return warm;
    }
  }

  const rows = await fetchPathTopicFolders(undefined, { includeInactive });
  if (rows.length) persistAllPathTopicFoldersCache(rows);
  return rows;
}

export {
  peekAllPathTopicFoldersCache,
  hydrateAllPathTopicFoldersCache,
} from '@/src/lib/super-admin/path-topic-folders-cache';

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
        ? 'Paths folders API is not available on this server - restart or update the backend.'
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

export async function reactivatePathTopicFolder(
  id: string,
): Promise<{ ok: boolean; data?: PathTopicFolder; message?: string }> {
  const res = await saFetch(`/api/super-admin/path-topic-folders/${encodeURIComponent(id)}/reactivate`, {
    method: 'POST',
  });
  if (!res.ok) {
    return { ok: false, message: res.message };
  }
  return {
    ok: true,
    data: res.data as PathTopicFolder | undefined,
    message: res.message,
  };
}

export async function deletePathTopicFolder(id: string): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/path-topic-folders/${encodeURIComponent(id)}`, {
    method: 'DELETE',
  });
  return { ok: res.ok, message: res.message };
}

export async function reorderPathTopicFolders(
  productCode: string,
  parentFolderId: string | null,
  orderedIds: string[],
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch('/api/super-admin/path-topic-folders/reorder', {
    method: 'PUT',
    body: JSON.stringify({ productCode, parentFolderId, orderedIds }),
  });
  return { ok: res.ok, message: res.message };
}
