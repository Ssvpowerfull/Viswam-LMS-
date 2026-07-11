import { apiFetch, unwrapApiRows } from '@/src/lib/api';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';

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
