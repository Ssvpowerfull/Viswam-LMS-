import { apiFetch } from '@/src/lib/api';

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
    const res = await apiFetch<{ data?: LicensedPathTopicFolder[] }>(
      `/api/${role}/path-topic-folders${q}`,
    );
    const body = res.data as { data?: LicensedPathTopicFolder[] };
    if (!res.ok) return [];
    return Array.isArray(body?.data) ? body.data : [];
  } catch {
    return [];
  }
}
