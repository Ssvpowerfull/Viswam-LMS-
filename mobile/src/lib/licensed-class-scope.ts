import { productCodesMatchCatalog } from '@/src/lib/product-catalog';
import type { TeacherProductScope } from '@/src/lib/teacher-api';

function resolvePathRowProductCode(row: {
  productCode?: string;
  subject?: { productCode?: string; name?: string } | string;
}): string {
  const direct = String(row.productCode || '').trim();
  if (direct) return direct;
  const sub = row.subject;
  if (sub && typeof sub === 'object') {
    const fromSubject = String(sub.productCode || '').trim();
    if (fromSubject) return fromSubject;
  }
  return '';
}

function normClass(value?: string | number | null): string {
  if (value == null) return '';
  const s = String(value).trim().replace(/^class\s+/i, '');
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  return s;
}

export function parseClassNumberFromLabel(label?: string | null): string | null {
  const s = String(label || '').trim();
  if (!s) return null;
  if (/^(?:chapter|ch|period|session|term|unit|lesson|part|module|topic|microschedule)\b/i.test(s)) {
    return null;
  }
  const prefixed = s.match(/^(?:class|level|grade|std|standard)\s*[:\-]?\s*(\d+)/i);
  if (prefixed) return String(parseInt(prefixed[1], 10));
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  const embedded = s.match(/\b(?:class|level|grade|std|standard)\s*[:\-]?\s*(\d+)\b/i);
  if (embedded) return String(parseInt(embedded[1], 10));
  const hyphenated = s.match(/\b(?:class|level|grade|std|standard)-(\d+)\b/i);
  if (hyphenated) return String(parseInt(hyphenated[1], 10));
  const subjectLike = s.match(/^[A-Za-z][A-Za-z0-9\s]*[_-](\d+)$/);
  if (subjectLike) return String(parseInt(subjectLike[1], 10));
  return null;
}

/** Explicit program levels take precedence over school-grade labels below them. */
export function folderScopeClassLabels(chain: Array<{ name?: string | null }>) {
  const labels = chain.flatMap((node, index) => {
    const classNumber = parseClassNumberFromLabel(node.name);
    if (!classNumber) return [];
    const isLevel = /^level\s*[:\-]?\s*\d+/i.test(String(node.name || '').trim());
    return [{ index, classNumber, isLevel }];
  });
  const levels = labels.filter((label) => label.isLevel);
  return labels[0]?.isLevel ? levels : labels;
}

export function licensedClassNumbersForProductScope(
  scope: TeacherProductScope | null,
  productCode: string,
  productName?: string,
): Set<string> {
  const set = new Set<string>();
  const want = String(productCode || '').trim().toUpperCase();
  for (const product of scope?.products || []) {
    const code = String(product.productCode || '').trim().toUpperCase();
    if (want && !productCodesMatchCatalog(want, code, productName, product.productName)) continue;
    for (const slot of product.slots || []) {
      const cn = normClass(slot.classNumber);
      if (cn) set.add(cn);
    }
  }
  return set;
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

export function rowMatchesLicensedProductScope(
  row: {
    classNumber?: string;
    productCode?: string;
    pathTopicFolderId?: string;
    subject?: { classNumber?: string; name?: string; productCode?: string } | string;
  },
  scope: TeacherProductScope | null,
): boolean {
  if (!scope?.products?.length) return false;

  const rowCode = String(resolvePathRowProductCode(row) || '').trim().toUpperCase();
  const subjectName = typeof row.subject === 'object' ? row.subject?.name : undefined;
  const rowClass = rowClassNumber(row);

  const relevant = rowCode
    ? scope.products.filter((p) =>
        productCodesMatchCatalog(p.productCode, rowCode, subjectName),
      )
    : scope.products;
  if (!relevant.length) return false;

  if (rowClass) {
    return relevant.some((product) =>
      (product.slots || []).some((slot) => normClass(slot.classNumber) === rowClass),
    );
  }

  // Untagged rows are product-wide (Super Admin folder content) - keep them when
  // the product is licensed. Folder-level class filtering happens in scopeFilterProductBrowse.
  return true;
}

export function filterLearningPathsToLicensedScope<
  T extends {
    classNumber?: string;
    productCode?: string;
    pathTopicFolderId?: string;
    subject?: { classNumber?: string; name?: string; productCode?: string } | string;
  },
>(items: T[], scope: TeacherProductScope | null): T[] {
  if (!scope?.products?.length) return [];
  return items.filter((row) => rowMatchesLicensedProductScope(row, scope));
}

export function filterPathFoldersToLicensedScope<
  T extends { _id: string; name?: string; productCode?: string; parentFolderId?: string | null },
>(folders: T[], scope: TeacherProductScope | null, productCode: string, productName?: string): T[] {
  if (!folders.length) return [];
  if (!scope?.products?.length) return [];

  const licensed = licensedClassNumbersForProductScope(scope, productCode, productName);
  if (!licensed.size) return [];

  const folderById = new Map(folders.map((folder) => [String(folder._id), folder]));

  return folders.filter((folder) => {
    const chain: T[] = [];
    let current: T | undefined = folder;
    const seen = new Set<string>();
    while (current) {
      const id = String(current._id);
      if (seen.has(id)) break;
      seen.add(id);
      chain.unshift(current);
      const parentId: string = current.parentFolderId ? String(current.parentFolderId) : '';
      current = parentId ? folderById.get(parentId) : undefined;
    }

    if (!licensed.size) return false;
    let sawAllowed = false;
    let sawDisallowed = false;
    for (const { classNumber: cn } of folderScopeClassLabels(chain)) {
      if (licensed.has(cn)) sawAllowed = true;
      else sawDisallowed = true;
    }
    if (sawDisallowed) return false;
    if (sawAllowed) return true;
    return licensed.size === 1;
  });
}
