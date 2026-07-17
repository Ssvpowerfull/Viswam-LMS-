import {
  normalizePathTopicFolders,
  type PathTopicFolder,
} from '@/src/lib/super-admin/path-topic-folders';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import { productCodesMatchCatalog } from '@/src/lib/product-catalog';

function normalizeProductCode(code?: string): string {
  return String(code || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

export type PathFolderRef = {
  _id: string;
  productCode: string;
  name?: string;
  parentFolderId?: string | null;
  sortOrder?: number;
};

export function folderParentId(folder: PathTopicFolder): string | null {
  const parent = folder.parentFolderId;
  return parent ? String(parent) : null;
}

export function childFolders(
  folders: PathTopicFolder[],
  parentId: string | null,
): PathTopicFolder[] {
  return normalizePathTopicFolders(folders)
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
  return normalizePathTopicFolders(folders).find((folder) => String(folder._id) === id) ?? null;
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

/** Super-admin Paths page - structure only, no video counts. */
export function folderStructureSubtitle(folderId: string, folders: PathTopicFolder[]): string {
  const childCount = childFolders(folders, folderId).length;
  if (!childCount) return 'Topic folder';
  return `${childCount} subfolder${childCount === 1 ? '' : 's'}`;
}

/** Folders for a licensed product - matches catalog aliases (WINNERS ↔ IIT_WINNERS) and content assignments. */
export function foldersForCatalogProduct<T extends PathFolderRef>(
  allFolders: T[],
  productCode: string,
  productName?: string,
  items?: Array<{ pathTopicFolderId?: string }>,
): T[] {
  const referencedIds = new Set(
    (items || []).map((row) => String(row.pathTopicFolderId || '').trim()).filter(Boolean),
  );
  const seen = new Set<string>();
  const out: T[] = [];
  for (const folder of normalizePathTopicFolders(allFolders)) {
    const id = String(folder._id);
    if (seen.has(id)) continue;
    const matchesProduct = productCodesMatchCatalog(
      productCode,
      folder.productCode,
      productName,
    );
    const matchesContent = referencedIds.has(id);
    if (matchesProduct || matchesContent) {
      seen.add(id);
      out.push(folder as T);
    }
  }
  return out;
}

/** Super-admin Paths - strict product code match (no catalog alias bleed across products). */
export function foldersForProductExact<T extends PathFolderRef>(
  folders: T[],
  productCode: string,
): T[] {
  const code = normalizeProductCode(productCode);
  if (!code) return [];
  return normalizePathTopicFolders(folders).filter(
    (folder) => normalizeProductCode(folder.productCode) === code,
  ) as T[];
}

/**
 * My Programs / Super Admin Paths - one product tile at a time.
 * Exact code wins; catalog alias only when the folder code is not owned by another visible product.
 */
export function foldersForBrowseProduct<T extends PathFolderRef>(
  allFolders: T[],
  productCode: string,
  productName: string | undefined,
  visibleProductCodes: string[],
): T[] {
  const code = normalizeProductCode(productCode);
  if (!code) return [];

  const visible = new Set(
    visibleProductCodes.map((row) => normalizeProductCode(row)).filter(Boolean),
  );

  const out: T[] = [];
  for (const folder of normalizePathTopicFolders(allFolders)) {
    const folderCode = normalizeProductCode(folder.productCode);
    if (!folderCode) continue;

    if (folderCode === code) {
      out.push(folder as T);
      continue;
    }

    if (visible.has(folderCode)) continue;

    if (productCodesMatchCatalog(code, folderCode, folder.name, productName)) {
      out.push(folder as T);
    }
  }
  return out;
}

export function countRootFoldersForProductExact(
  folders: PathTopicFolder[],
  productCode: string,
): number {
  return foldersForProductExact(folders, productCode).filter(
    (folder) => !folderParentId(folder),
  ).length;
}

export function countRootFoldersForBrowseProduct(
  folders: PathTopicFolder[],
  productCode: string,
  productName: string | undefined,
  visibleProductCodes: string[],
): number {
  return foldersForBrowseProduct(folders, productCode, productName, visibleProductCodes).filter(
    (folder) => !folderParentId(folder),
  ).length;
}

export function countAllFoldersForBrowseProduct(
  folders: PathTopicFolder[],
  productCode: string,
  productName: string | undefined,
  visibleProductCodes: string[],
): number {
  return foldersForBrowseProduct(folders, productCode, productName, visibleProductCodes).length;
}

/** Items directly assigned to one folder (normalized id match). */
export function countItemsInFolder(
  items: Array<{ pathTopicFolderId?: unknown }>,
  folderId: string | null | undefined,
): number {
  const id = normalizePathTopicFolderId(folderId);
  if (!id) return 0;
  return items.filter((row) => normalizePathTopicFolderId(row.pathTopicFolderId) === id).length;
}

/** Folder id plus all nested subfolder ids. */
export function descendantFolderIds(
  folders: PathFolderRef[],
  folderId: string | null | undefined,
): Set<string> {
  const rootId = normalizePathTopicFolderId(folderId);
  if (!rootId) return new Set();

  const ids = new Set<string>([rootId]);
  const queue = [rootId];
  while (queue.length) {
    const parentId = queue.shift();
    if (!parentId) continue;
    for (const child of childFolders(folders as PathTopicFolder[], parentId)) {
      const childId = String(child._id);
      if (ids.has(childId)) continue;
      ids.add(childId);
      queue.push(childId);
    }
  }
  return ids;
}

/** Items in this folder and every nested subfolder - used for folder list subtitles. */
export function countItemsInFolderTree(
  items: Array<{ pathTopicFolderId?: unknown }>,
  folders: PathFolderRef[],
  folderId: string | null | undefined,
): number {
  const folderIds = descendantFolderIds(folders, folderId);
  if (!folderIds.size) return 0;
  return items.filter((row) => {
    const id = normalizePathTopicFolderId(row.pathTopicFolderId);
    return id ? folderIds.has(id) : false;
  }).length;
}

export function itemsAssignedToProductFolders<T extends { pathTopicFolderId?: unknown }>(
  items: T[],
  productFolders: PathFolderRef[],
): T[] {
  if (!productFolders.length) return [];
  const folderIds = new Set(
    productFolders
      .map((folder) => normalizePathTopicFolderId(folder._id))
      .filter((id): id is string => Boolean(id)),
  );
  return items.filter((row) => {
    const folderId = normalizePathTopicFolderId(row.pathTopicFolderId);
    return folderId ? folderIds.has(folderId) : false;
  });
}

/** Items assigned to this product's path folders (folder id is source of truth). */
export function countItemsInProductFolders(
  items: Array<{ pathTopicFolderId?: unknown }>,
  productFolders: PathFolderRef[],
): number {
  return itemsAssignedToProductFolders(items, productFolders).length;
}

export function computeProductBrowseStats(
  allFolders: PathTopicFolder[],
  items: Array<{ pathTopicFolderId?: unknown }>,
  productCode: string,
  productName: string | undefined,
  visibleProductCodes: string[],
): { rootFolderCount: number; totalFolderCount: number; itemCount: number } {
  const productFolders = foldersForBrowseProduct(
    allFolders,
    productCode,
    productName,
    visibleProductCodes,
  );
  return {
    rootFolderCount: productFolders.filter((folder) => !folderParentId(folder)).length,
    totalFolderCount: productFolders.length,
    itemCount: countItemsInProductFolders(items, productFolders),
  };
}

/** Super Admin Paths - exact product code only (each Modules product is separate). */
export function computeExactProductBrowseStats(
  allFolders: PathTopicFolder[],
  items: Array<{ pathTopicFolderId?: unknown }>,
  productCode: string,
): { rootFolderCount: number; totalFolderCount: number; itemCount: number } {
  const productFolders = foldersForProductExact(allFolders, productCode);
  return {
    rootFolderCount: productFolders.filter((folder) => !folderParentId(folder)).length,
    totalFolderCount: productFolders.length,
    itemCount: countItemsInProductFolders(items, productFolders),
  };
}

export function productBrowseStatsSubtitle(folderCount: number, itemCount: number): string {
  return `${folderCount} folder${folderCount === 1 ? '' : 's'} · ${itemCount} item${itemCount === 1 ? '' : 's'}`;
}

export function countFoldersForProduct(
  folders: PathTopicFolder[],
  productCode: string,
  productName?: string,
): number {
  return foldersForCatalogProduct(folders, productCode, productName).length;
}

/** Top-level folders only - matches what Super Admin Paths shows when you open a product. */
export function countRootFoldersForProduct(
  folders: PathTopicFolder[],
  productCode: string,
  productName?: string,
): number {
  return foldersForCatalogProduct(folders, productCode, productName).filter(
    (folder) => !folderParentId(folder),
  ).length;
}