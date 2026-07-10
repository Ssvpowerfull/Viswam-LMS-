import type { PathTopicFolder } from '@/src/lib/super-admin/path-topic-folders';

export function folderParentId(folder: PathTopicFolder): string | null {
  const parent = folder.parentFolderId;
  return parent ? String(parent) : null;
}

export function childFolders(
  folders: PathTopicFolder[],
  parentId: string | null,
): PathTopicFolder[] {
  return folders
    .filter((folder) => folderParentId(folder) === parentId)
    .sort((a, b) => {
      const oa = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
      const ob = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
      if (oa !== ob) return oa - ob;
      return a.name.localeCompare(b.name, undefined, { numeric: true });
    });
}

export function folderById(
  folders: PathTopicFolder[],
  folderId: string | null | undefined,
): PathTopicFolder | null {
  const id = String(folderId || '').trim();
  if (!id) return null;
  return folders.find((folder) => String(folder._id) === id) ?? null;
}

export function folderSubtitle(
  folderId: string,
  folders: PathTopicFolder[],
  videoCount: number,
): string {
  const childCount = childFolders(folders, folderId).length;
  const parts: string[] = [];
  if (childCount) parts.push(`${childCount} subfolder${childCount === 1 ? '' : 's'}`);
  parts.push(`${videoCount} video${videoCount === 1 ? '' : 's'}`);
  return parts.join(' · ');
}

/** Super-admin Paths page — structure only, no video counts. */
export function folderStructureSubtitle(folderId: string, folders: PathTopicFolder[]): string {
  const childCount = childFolders(folders, folderId).length;
  if (!childCount) return 'Topic folder';
  return `${childCount} subfolder${childCount === 1 ? '' : 's'}`;
}

export function countFoldersForProduct(folders: PathTopicFolder[], productCode: string): number {
  const code = String(productCode || '').trim().toUpperCase();
  return folders.filter((folder) => String(folder.productCode || '').toUpperCase() === code).length;
}
