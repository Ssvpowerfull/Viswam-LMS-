import { productCodesMatchCatalog } from '@/src/lib/product-catalog';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import type { DashboardBootstrap } from '@/src/lib/student';
import type { TeacherProductScope } from '@/src/lib/teacher-api';
import {
  filterLearningPathsToLicensedScope,
  licensedClassNumbersForProductScope,
  parseClassNumberFromLabel,
} from '@/src/lib/licensed-class-scope';

/** Student My Programs — one slot per licensed product for the assigned class. */
export function buildStudentProductScope(
  bootstrap: DashboardBootstrap | null | undefined,
): TeacherProductScope | null {
  const products = bootstrap?.productScope?.products || [];
  if (!products.length) return null;

  const classNum = String(bootstrap?.studentClassNumber || '')
    .trim()
    .replace(/^class\s+/i, '');
  const slots = classNum
    ? [
        {
          classNumber: classNum,
          label: `Class ${classNum}`,
          subjects: [] as string[],
          tag: 'subjects' as const,
        },
      ]
    : [];

  return {
    teacherId: 'student',
    products: products.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
      structureType: (p.structureType === 'level_based' ? 'level_based' : 'class_based') as
        | 'class_based'
        | 'level_based',
      posterUrl: p.posterUrl,
      updatedAt: p.updatedAt,
      sortOrder: p.sortOrder,
      slots,
    })),
  };
}

function normClass(value?: string | number | null): string {
  if (value == null) return '';
  const s = String(value).trim().replace(/^class\s+/i, '');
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
  if (sub && typeof sub === 'object') {
    const fromSubject = normClass(sub.classNumber);
    if (fromSubject) return fromSubject;
    const name = String(sub.name || '');
    const m = name.match(/_(\d+)$/);
    if (m) return normClass(m[1]);
  }
  return '';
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
    const parentId = current.parentFolderId ? String(current.parentFolderId) : '';
    current = parentId ? folderById.get(parentId) : undefined;
  }
  return chain;
}

function folderChainMatchesLicensedClasses<
  T extends { _id: string; name?: string; parentFolderId?: string | null },
>(folder: T, folderById: Map<string, T>, licensed: Set<string>): boolean {
  return folderChainMatchesLicensedClassesFromChain(folderChain(folder, folderById), licensed);
}

function folderChainMatchesLicensedClassesFromChain<
  T extends { name?: string },
>(chain: T[], licensed: Set<string>): boolean {
  if (!licensed.size) return false;
  let sawAllowed = false;
  let sawDisallowed = false;
  for (const node of chain) {
    const cn = parseClassNumberFromLabel(node.name);
    if (!cn) continue;
    if (licensed.has(cn)) sawAllowed = true;
    else sawDisallowed = true;
  }
  if (sawDisallowed) return false;
  if (sawAllowed) return true;
  return licensed.size === 1;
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
    const parentId = current.parentFolderId ? String(current.parentFolderId) : '';
    current = parentId ? folderById.get(parentId) : undefined;
  }
}

function addFolderDescendants<T extends { _id: string; parentFolderId?: string | null }>(
  allowed: Set<string>,
  folders: T[],
): void {
  const byParent = new Map<string, string[]>();
  for (const folder of folders) {
    const parentId = folder.parentFolderId ? String(folder.parentFolderId) : '';
    const list = byParent.get(parentId) || [];
    list.push(String(folder._id));
    byParent.set(parentId, list);
  }
  const queue = [...allowed];
  while (queue.length) {
    const parentId = queue.shift();
    if (!parentId) continue;
    for (const childId of byParent.get(parentId) || []) {
      if (allowed.has(childId)) continue;
      allowed.add(childId);
      queue.push(childId);
    }
  }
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
    return { folders: [], items: scopedItems };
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
  addFolderDescendants(allowedFolderIds, folders);

  const allowedFolders = folders.filter((folder) => allowedFolderIds.has(String(folder._id)));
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

/** Licensed products for My Programs tiles (class slots may still be empty while loading). */
export function assignedProductsFromScope(
  scope: TeacherProductScope | null | undefined,
): AssignedScopeProduct[] {
  if (!scope?.products?.length) return [];
  return scope.products.map((product) => ({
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
  if (typeof group.folderCount === 'number') return group.folderCount;
  if (typeof group.subCount === 'number') return group.subCount;
  if (typeof group.classCount === 'number') return group.classCount;
  if (Array.isArray(group.productFolders)) return group.productFolders.length;
  return 0;
}

/** Hide unlicensed empty products; keep assigned tiles even before folders/content load. */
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
>(
  groups: T[],
  opts?: { keepAbacusEmpty?: boolean; keepLicensedCodes?: string[] },
): T[] {
  const licensed = new Set(
    (opts?.keepLicensedCodes || [])
      .map((code) => String(code || '').trim().toUpperCase())
      .filter(Boolean),
  );
  return groups.filter((group) => {
    if (opts?.keepAbacusEmpty === true && /abacus/i.test(`${group.code} ${group.label || ''}`)) {
      return true;
    }
    const code = String(group.code || '').trim();
    if (licensed.size) {
      for (const want of licensed) {
        if (productCodesMatchCatalog(want, code, group.label)) return true;
      }
    }
    const items = group.itemCount ?? 0;
    const folders = browseGroupFolderCount(group);
    return items > 0 || folders > 0;
  });
}
