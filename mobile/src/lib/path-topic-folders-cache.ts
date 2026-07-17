import type { LicensedPathTopicFolder } from '@/src/lib/path-topic-folders';
import { clearScreenCache, readScreenCache, writeScreenCache } from '@/src/lib/screen-cache';

type FolderRole = 'admin' | 'teacher' | 'student';

const memoryByRole = new Map<FolderRole, LicensedPathTopicFolder[]>();

function cacheKey(role: FolderRole): string {
  return `path-topic-folders:${role}`;
}

export function peekLicensedPathTopicFolders(role: FolderRole): LicensedPathTopicFolder[] | null {
  const rows = memoryByRole.get(role);
  return rows?.length ? rows : null;
}

export async function hydrateLicensedPathTopicFolders(
  role: FolderRole,
): Promise<LicensedPathTopicFolder[] | null> {
  const warm = peekLicensedPathTopicFolders(role);
  if (warm) return warm;

  const persisted = await readScreenCache<LicensedPathTopicFolder[]>(cacheKey(role));
  if (!persisted?.length) return null;
  memoryByRole.set(role, persisted);
  return persisted;
}

export function persistLicensedPathTopicFolders(
  role: FolderRole,
  rows: LicensedPathTopicFolder[],
): void {
  if (!rows.length) return;
  memoryByRole.set(role, rows);
  void writeScreenCache(cacheKey(role), rows);
}

export async function clearLicensedPathTopicFoldersCache(role?: FolderRole): Promise<void> {
  if (role) {
    memoryByRole.delete(role);
    await clearScreenCache(cacheKey(role));
    return;
  }
  memoryByRole.clear();
  await Promise.all([
    clearScreenCache(cacheKey('admin')),
    clearScreenCache(cacheKey('teacher')),
    clearScreenCache(cacheKey('student')),
  ]);
}
