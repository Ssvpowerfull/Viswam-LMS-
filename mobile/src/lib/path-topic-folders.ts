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

async function requestLicensedPathTopicFolders(
  role: 'admin' | 'teacher' | 'student',
  productCode?: string,
): Promise<LicensedPathTopicFolder[]> {
  const q = productCode ? `?productCode=${encodeURIComponent(productCode)}` : '';
  const res = await apiFetch(`/api/${role}/path-topic-folders${q}`);
  if (!res.ok || (res.data as { success?: boolean } | null)?.success === false) {
    throw new Error('Unable to load program folders. Please try again.');
  }
  return unwrapApiRows<LicensedPathTopicFolder>(res.data).map((folder) => ({
    ...folder,
    _id: String(folder._id || '').trim(),
    productCode: String(folder.productCode || '').trim(),
    parentFolderId: folder.parentFolderId
      ? normalizePathTopicFolderId(folder.parentFolderId) || null
      : null,
  }));
}

/** Legacy callers can fall back to their content list when folder loading fails. */
export async function fetchLicensedPathTopicFolders(
  role: 'admin' | 'teacher' | 'student',
  productCode?: string,
): Promise<LicensedPathTopicFolder[]> {
  try {
    return await requestLicensedPathTopicFolders(role, productCode);
  } catch {
    return [];
  }
}

const FOLDERS_NETWORK_TTL_MS = 90_000;
const foldersInflight = new Map<string, Promise<LicensedPathTopicFolder[]>>();
const foldersFetchedAt = new Map<string, number>();

/** Forget in-flight and freshness state (called on sign-in/out). */
export function resetLicensedPathTopicFoldersFetchState(): void {
  foldersInflight.clear();
  foldersFetchedAt.clear();
}

function fetchFoldersCoalesced(
  role: 'admin' | 'teacher' | 'student',
): Promise<LicensedPathTopicFolder[]> {
  const pending = foldersInflight.get(role);
  if (pending) return pending;
  const request = requestLicensedPathTopicFolders(role)
    .then((rows) => {
      persistLicensedPathTopicFolders(role, rows);
      foldersFetchedAt.set(role, Date.now());
      return rows;
    })
    .finally(() => {
      foldersInflight.delete(role);
    });
  foldersInflight.set(role, request);
  return request;
}

/** Reuse fresh folders; return the refreshed tree to the caller when stale. */
export async function loadLicensedPathTopicFolders(
  role: 'admin' | 'teacher' | 'student',
  opts?: { refresh?: boolean },
): Promise<LicensedPathTopicFolder[]> {
  if (!opts?.refresh) {
    const warm = peekLicensedPathTopicFolders(role) ?? (await hydrateLicensedPathTopicFolders(role));
    if (warm) {
      const fetchedAt = foldersFetchedAt.get(role) || 0;
      if (Date.now() - fetchedAt <= FOLDERS_NETWORK_TTL_MS) return warm;
    }
  }

  return fetchFoldersCoalesced(role);
}

export { peekLicensedPathTopicFolders, hydrateLicensedPathTopicFolders } from '@/src/lib/path-topic-folders-cache';
