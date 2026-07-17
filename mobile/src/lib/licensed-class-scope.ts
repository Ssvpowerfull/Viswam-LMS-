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
  const prefixed = s.match(/^(?:class|level|grade)\s*(\d+)/i);
  if (prefixed) return String(parseInt(prefixed[1], 10));
  if (/^\d+$/.test(s)) return String(parseInt(s, 10));
  const embedded = s.match(/\b(?:class|level|grade)\s*(\d+)\b/i);
  if (embedded) return String(parseInt(embedded[1], 10));
  return null;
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

  return false;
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
  if (!licensed.size) {
    return scope.products.some((product) =>
      productCodesMatchCatalog(
        String(productCode || '').trim().toUpperCase(),
        String(product.productCode || '').trim().toUpperCase(),
        productName,
        product.productName,
      ),
    )
      ? folders
      : [];
  }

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
      const parentId = current.parentFolderId ? String(current.parentFolderId) : '';
      current = parentId ? folderById.get(parentId) : undefined;
    }

    for (const node of chain) {
      const cn = parseClassNumberFromLabel(node.name);
      if (cn && !licensed.has(cn)) return false;
    }
    return true;
  });
}
