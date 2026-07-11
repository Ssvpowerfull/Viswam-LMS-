import type { PathTopicFolder } from "@/lib/super-admin/path-topic-folders";
import { normalizeProductCode } from "@/lib/products";
import { productCodesMatchCatalog } from "@/lib/product-catalog-match";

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
  return folders
    .filter((folder) => folderParentId(folder) === parentId)
    .sort((a, b) => {
      const oa = typeof a.sortOrder === "number" ? a.sortOrder : 0;
      const ob = typeof b.sortOrder === "number" ? b.sortOrder : 0;
      if (oa !== ob) return oa - ob;
      return a.name.localeCompare(b.name, undefined, { numeric: true });
    });
}

export function folderById(
  folders: PathTopicFolder[],
  folderId: string | null | undefined,
): PathTopicFolder | null {
  const id = String(folderId || "").trim();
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
  if (childCount) parts.push(`${childCount} subfolder${childCount === 1 ? "" : "s"}`);
  parts.push(`${videoCount} video${videoCount === 1 ? "" : "s"}`);
  return parts.join(" · ");
}

/** Super-admin Paths page — structure only, no video counts. */
export function folderStructureSubtitle(folderId: string, folders: PathTopicFolder[]): string {
  const childCount = childFolders(folders, folderId).length;
  if (!childCount) return "Topic folder";
  return `${childCount} subfolder${childCount === 1 ? "" : "s"}`;
}

/** Folders for a licensed product — matches catalog aliases (WINNERS ↔ IIT_WINNERS) and content assignments. */
export function foldersForCatalogProduct<T extends PathFolderRef>(
  allFolders: T[],
  productCode: string,
  productName?: string,
  items?: Array<{ pathTopicFolderId?: string }>,
): T[] {
  const referencedIds = new Set(
    (items || []).map((row) => String(row.pathTopicFolderId || "").trim()).filter(Boolean),
  );
  const seen = new Set<string>();
  const out: T[] = [];
  for (const folder of allFolders) {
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
      out.push(folder);
    }
  }
  return out;
}

/** Super-admin Paths — strict product code match (no catalog alias bleed across products). */
export function foldersForProductExact<T extends PathFolderRef>(
  folders: T[],
  productCode: string,
): T[] {
  const code = normalizeProductCode(productCode);
  if (!code) return [];
  return folders.filter((folder) => normalizeProductCode(folder.productCode) === code);
}

export function countRootFoldersForProductExact(
  folders: PathTopicFolder[],
  productCode: string,
): number {
  return foldersForProductExact(folders, productCode).filter(
    (folder) => !folderParentId(folder),
  ).length;
}

export function countFoldersForProduct(
  folders: PathTopicFolder[],
  productCode: string,
  productName?: string,
): number {
  return foldersForCatalogProduct(folders, productCode, productName).length;
}
