import { apiFetch, unwrapApiRows } from '@/src/lib/api';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import {
  hydrateLicensedPathTopicFolders,
  peekLicensedPathTopicFolders,
  persistLicensedPathTopicFolders,
} from '@/src/lib/path-topic-folders-cache';

export type LicensedPathTopicFolder = {
  _id: string;
  productCode: string;
  name: string;
  parentFolderId?: string | null;
  sortOrder?: number;
};

/** Read-only path folder tree for My Programs browse (admin / teacher / student). */
export async function fetchLicensedPathTopicFolders(
  role: 'admin' | 'teacher' | 'student',
  productCode?: string,
): Promise<LicensedPathTopicFolder[]> {
  try {
    const q = productCode ? `?productCode=${encodeURIComponent(productCode)}` : '';
    const res = await apiFetch(`/api/${role}/path-topic-folders${q}`);
    if (!res.ok) return [];
    return unwrapApiRows<LicensedPathTopicFolder>(res.data).map((folder) => ({
      ...folder,
      _id: String(folder._id || '').trim(),
      productCode: String(folder.productCode || '').trim(),
      parentFolderId: folder.parentFolderId
        ? normalizePathTopicFolderId(folder.parentFolderId) || null
        : null,
    }));
  } catch {
    return [];
  }
}

/** Cached load — returns warm folders instantly, refreshes in background when possible. */
export async function loadLicensedPathTopicFolders(
  role: 'admin' | 'teacher' | 'student',
  opts?: { refresh?: boolean },
): Promise<LicensedPathTopicFolder[]> {
  if (!opts?.refresh) {
    const warm = peekLicensedPathTopicFolders(role) ?? (await hydrateLicensedPathTopicFolders(role));
    if (warm?.length) {
      void fetchLicensedPathTopicFolders(role).then((rows) => {
        if (rows.length) persistLicensedPathTopicFolders(role, rows);
      });
      return warm;
    }
  }

  const rows = await fetchLicensedPathTopicFolders(role);
  if (rows.length) persistLicensedPathTopicFolders(role, rows);
  return rows;
}

export { peekLicensedPathTopicFolders, hydrateLicensedPathTopicFolders } from '@/src/lib/path-topic-folders-cache';
