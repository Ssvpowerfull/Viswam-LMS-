import { productCodesMatchCatalog } from "@/lib/product-catalog-match";
import type { DashboardBootstrapPayload } from "@/lib/dashboard-bootstrap";
import {
  filterLearningPathsToLicensedScope,
  licensedClassNumbersForProductScope,
  parseClassNumberFromLabel,
} from "@/lib/licensed-class-scope";
import { normalizePathTopicFolderId } from "@/lib/path-folder-id";
import type { TeacherProductScope } from "@/lib/teacher-api";

/** Student My Programs — one slot per licensed product for the assigned class. */
export function buildStudentProductScope(
  bootstrap: DashboardBootstrapPayload | null | undefined,
): TeacherProductScope | null {
  const products = bootstrap?.productScope?.products || [];
  if (!products.length) return null;

  const classNum = String(bootstrap?.studentClassNumber || "")
    .trim()
    .replace(/^class\s+/i, "");
  const slots = classNum
    ? [
        {
          classNumber: classNum,
          label: `Class ${classNum}`,
          subjects: [] as string[],
          tag: "subjects" as const,
        },
      ]
    : [];

  return {
    teacherId: "student",
    products: products.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
      structureType: (p.structureType === "level_based" ? "level_based" : "class_based") as
        | "class_based"
        | "level_based",
      posterUrl: p.posterUrl,
      updatedAt: p.updatedAt,
      sortOrder: p.sortOrder,
      slots,
    })),
  };
}

function normClass(value?: string | number | null): string {
  if (value == null) return "";
  const s = String(value).trim().replace(/^class\s+/i, "");
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  return s;
}

function rowClassNumber(row: {
  classNumber?: string;
  subject?: { classNumber?: string; name?: string } | string;
}): string {
  const direct = normClass(row.classNumber);
  if (direct) return direct;
  const sub = row.subject;
  if (sub && typeof sub === "object") {
    const fromSubject = normClass(sub.classNumber);
    if (fromSubject) return fromSubject;
    const name = String(sub.name || "");
    const m = name.match(/_(\d+)$/);
    if (m) return normClass(m[1]);
  }
  return "";
}

function folderChain<T extends { _id: string; name?: string; parentFolderId?: string | null }>(
  folder: T,
  folderById: Map<string, T>,
): T[] {
  const chain: T[] = [];
  let current: T | undefined = folder;
  const seen = new Set<string>();
  while (current) {
    const id = String(current._id);
    if (seen.has(id)) break;
    seen.add(id);
    chain.unshift(current);
    const parentId = current.parentFolderId ? String(current.parentFolderId) : "";
    current = parentId ? folderById.get(parentId) : undefined;
  }
  return chain;
}

function folderChainMatchesLicensedClasses<
  T extends { _id: string; name?: string; parentFolderId?: string | null },
>(folder: T, folderById: Map<string, T>, licensed: Set<string>): boolean {
  if (!licensed.size) return false;
  for (const node of folderChain(folder, folderById)) {
    const cn = parseClassNumberFromLabel(node.name);
    if (cn && !licensed.has(cn)) return false;
  }
  // Custom Super Admin folder trees may omit class/level labels — show when product is licensed.
  return true;
}

function addFolderAncestors<T extends { _id: string; parentFolderId?: string | null }>(
  folderId: string,
  folderById: Map<string, T>,
  allowed: Set<string>,
): void {
  let current = folderById.get(folderId);
  while (current) {
    const id = String(current._id);
    if (allowed.has(id)) break;
    allowed.add(id);
    const parentId = current.parentFolderId ? String(current.parentFolderId) : "";
    current = parentId ? folderById.get(parentId) : undefined;
  }
}

function productLicensedInScope(
  scope: TeacherProductScope | null,
  productCode: string,
  productName?: string,
): boolean {
  const want = String(productCode || "").trim().toUpperCase();
  if (!want || !scope?.products?.length) return false;
  return scope.products.some((product) =>
    productCodesMatchCatalog(
      want,
      String(product.productCode || "").trim().toUpperCase(),
      productName,
      product.productName,
    ),
  );
}

/** Keep only folders + items for assigned classes (label tree + in-scope content). */
export function scopeFilterProductBrowse<
  TFolder extends { _id: string; name?: string; productCode?: string; parentFolderId?: string | null },
  TItem extends {
    classNumber?: string;
    productCode?: string;
    pathTopicFolderId?: string;
    subject?: { classNumber?: string; name?: string; productCode?: string } | string;
  },
>(
  folders: TFolder[],
  items: TItem[],
  scope: TeacherProductScope | null,
  productCode: string,
  productName?: string,
): { folders: TFolder[]; items: TItem[] } {
  if (!folders.length) {
    return { folders: [], items: filterLearningPathsToLicensedScope(items, scope) };
  }
  if (!scope?.products?.length) return { folders: [], items: [] };

  const licensed = licensedClassNumbersForProductScope(scope, productCode, productName);
  const scopedItems = filterLearningPathsToLicensedScope(items, scope);
  if (!licensed.size) {
    return productLicensedInScope(scope, productCode, productName)
      ? { folders, items: scopedItems }
      : { folders: [], items: scopedItems };
  }

  const folderById = new Map(folders.map((folder) => [String(folder._id), folder]));
  const classMatchedItems = scopedItems.filter((row) => {
    const rowClass = rowClassNumber(row);
    return rowClass ? licensed.has(rowClass) : false;
  });

  const allowedFolderIds = new Set<string>();
  for (const folder of folders) {
    if (folderChainMatchesLicensedClasses(folder, folderById, licensed)) {
      allowedFolderIds.add(String(folder._id));
      addFolderAncestors(String(folder._id), folderById, allowedFolderIds);
    }
  }
  for (const row of classMatchedItems) {
    const folderId = normalizePathTopicFolderId(row.pathTopicFolderId);
    if (folderId) addFolderAncestors(folderId, folderById, allowedFolderIds);
  }
  for (const row of scopedItems) {
    const folderId = normalizePathTopicFolderId(row.pathTopicFolderId);
    if (folderId && folderById.has(folderId)) {
      addFolderAncestors(folderId, folderById, allowedFolderIds);
    }
  }

  let allowedFolders = folders.filter((folder) => allowedFolderIds.has(String(folder._id)));
  if (!allowedFolders.length && productLicensedInScope(scope, productCode, productName)) {
    const hasClassTaggedFolder = folders.some((folder) =>
      Boolean(parseClassNumberFromLabel(folder.name)),
    );
    if (!hasClassTaggedFolder) {
      allowedFolders = folders;
    }
  }
  const allowedFolderIdSet = new Set(allowedFolders.map((folder) => String(folder._id)));

  const filteredItems = scopedItems.filter((row) => {
    const rowClass = rowClassNumber(row);
    if (rowClass) return licensed.has(rowClass);
    const folderId = normalizePathTopicFolderId(row.pathTopicFolderId);
    if (!folderId || !allowedFolderIdSet.has(folderId)) return false;
    const folder = folderById.get(folderId);
    return folder ? folderChainMatchesLicensedClasses(folder, folderById, licensed) : false;
  });

  return { folders: allowedFolders, items: filteredItems };
}

export type AssignedScopeProduct = {
  productCode: string;
  productName: string;
  structureType?: string;
  posterUrl?: string;
  sortOrder?: number;
  updatedAt?: string;
};

/** Products explicitly assigned in scope (must have at least one class/level slot). */
export function assignedProductsFromScope(
  scope: TeacherProductScope | null | undefined,
): AssignedScopeProduct[] {
  if (!scope?.products?.length) return [];
  return scope.products
    .filter((product) =>
      (product.slots || []).some((slot) => String(slot.classNumber || "").trim()),
    )
    .map((product) => ({
      productCode: product.productCode,
      productName: product.productName,
      structureType: product.structureType,
      posterUrl: product.posterUrl,
      sortOrder: product.sortOrder,
      updatedAt: product.updatedAt,
    }));
}

function browseGroupFolderCount(group: {
  folderCount?: number;
  subCount?: number;
  classCount?: number;
  productFolders?: unknown[];
}): number {
  if (typeof group.folderCount === "number") return group.folderCount;
  if (typeof group.subCount === "number") return group.subCount;
  if (typeof group.classCount === "number") return group.classCount;
  if (Array.isArray(group.productFolders)) return group.productFolders.length;
  return 0;
}

/** Hide assigned products that have no folders or items after class scoping. */
export function filterBrowseProductGroups<
  T extends {
    code: string;
    label?: string;
    itemCount?: number;
    folderCount?: number;
    subCount?: number;
    classCount?: number;
    productFolders?: unknown[];
  },
>(groups: T[], opts?: { keepAbacusEmpty?: boolean }): T[] {
  return groups.filter((group) => {
    if (opts?.keepAbacusEmpty !== false && /abacus/i.test(`${group.code} ${group.label || ""}`)) {
      return true;
    }
    const items = group.itemCount ?? 0;
    const folders = browseGroupFolderCount(group);
    return items > 0 || folders > 0;
  });
}
