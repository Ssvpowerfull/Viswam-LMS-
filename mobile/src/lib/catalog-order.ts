export type CatalogOrderRow = {
  catalogOrder?: number | null;
  createdAt?: string | Date | null;
  title?: string | null;
  chapter?: string | null;
  module?: string | null;
};

/** Period index from titles like "Period -6", "period-4", "Period 1". */
export function extractPeriodNumber(value?: string | null): number | null {
  const t = String(value || '').trim();
  if (!t) return null;
  const match = t.match(/\bperiod\b[\s:\-–—]*(\d+)/i);
  if (!match?.[1]) return null;
  const n = parseInt(match[1], 10);
  return Number.isNaN(n) ? null : n;
}

/** Lesson index from "Unit 2", "Chapter 3", or plain digits (ordering only). */
export function extractLessonSequenceNumber(value?: string | null): number | null {
  const period = extractPeriodNumber(value);
  if (period !== null) return period;

  const t = String(value || '').trim();
  if (!t) return null;

  const unit = t.match(/\bunit\b[\s:\-–—]*(\d+)/i);
  if (unit?.[1]) {
    const n = parseInt(unit[1], 10);
    return Number.isNaN(n) ? null : n;
  }

  const chapter = t.match(/\bchapter\b[\s:\-–—]*(\d+)/i);
  if (chapter?.[1]) {
    const n = parseInt(chapter[1], 10);
    return Number.isNaN(n) ? null : n;
  }

  if (/^\d{1,2}$/.test(t)) {
    const n = parseInt(t, 10);
    return Number.isNaN(n) ? null : n;
  }

  return null;
}

function periodFromRow(row: CatalogOrderRow): number | null {
  return extractPeriodNumber(row.title) ?? extractPeriodNumber(row.chapter) ?? extractPeriodNumber(row.module);
}

function sequenceFromRow(row: CatalogOrderRow): number | null {
  return (
    extractLessonSequenceNumber(row.title) ??
    extractLessonSequenceNumber(row.chapter) ??
    extractLessonSequenceNumber(row.module)
  );
}

/** Match backend compareContentCatalogOrder — lower catalogOrder first, then createdAt. */
export function compareCatalogOrder(a: CatalogOrderRow, b: CatalogOrderRow): number {
  const oa = typeof a?.catalogOrder === 'number' && a.catalogOrder > 0 ? a.catalogOrder : 0;
  const ob = typeof b?.catalogOrder === 'number' && b.catalogOrder > 0 ? b.catalogOrder : 0;
  if (oa > 0 && ob > 0 && oa !== ob) return oa - ob;
  if (oa > 0 && ob === 0) return -1;
  if (oa === 0 && ob > 0) return 1;
  const ta = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
  const tb = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (ta !== tb) return ta - tb;
  return String(a?.title || '').localeCompare(String(b?.title || ''), undefined, {
    numeric: true,
  });
}

/** Learning-path rows — super-admin catalogOrder first; title heuristics only for legacy rows. */
export function compareLearningPathContentOrder(
  a: CatalogOrderRow,
  b: CatalogOrderRow,
): number {
  const oa = typeof a?.catalogOrder === 'number' && a.catalogOrder > 0 ? a.catalogOrder : 0;
  const ob = typeof b?.catalogOrder === 'number' && b.catalogOrder > 0 ? b.catalogOrder : 0;
  if (oa > 0 || ob > 0) {
    return compareCatalogOrder(a, b);
  }

  const periodA = periodFromRow(a);
  const periodB = periodFromRow(b);
  if (periodA !== null && periodB !== null && periodA !== periodB) return periodA - periodB;
  if (periodA !== null && periodB === null) return -1;
  if (periodA === null && periodB !== null) return 1;

  const sa = sequenceFromRow(a);
  const sb = sequenceFromRow(b);
  if (sa !== null && sb !== null && sa !== sb) return sa - sb;
  if (sa !== null && sb === null) return -1;
  if (sa === null && sb !== null) return 1;

  return compareCatalogOrder(a, b);
}

export function sortByCatalogOrder<T extends CatalogOrderRow>(items: T[]): T[] {
  return [...items].sort(compareCatalogOrder);
}

export function sortLearningPathContentRows<T extends CatalogOrderRow>(items: T[]): T[] {
  return [...items].sort(compareLearningPathContentOrder);
}

type ProductSortable = {
  code?: string;
  productCode?: string;
  name?: string;
  productName?: string;
  sortOrder?: number;
};

function normCode(code?: string): string {
  return String(code || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

export function compareProductsByCatalogOrder(a: ProductSortable, b: ProductSortable): number {
  const oa = Number(a.sortOrder) || 0;
  const ob = Number(b.sortOrder) || 0;
  if (oa !== ob) return oa - ob;
  const na = String(a.name || a.productName || a.code || a.productCode || '');
  const nb = String(b.name || b.productName || b.code || b.productCode || '');
  return na.localeCompare(nb, undefined, { numeric: true, sensitivity: 'base' });
}

export function sortProductsByCatalogOrder<T extends ProductSortable>(products: T[]): T[] {
  return [...products].sort(compareProductsByCatalogOrder);
}

export function sortLicensedProductsByCatalogOrder<T extends ProductSortable>(
  rows: T[],
  catalog?: Array<{ code?: string; sortOrder?: number; name?: string }>,
): T[] {
  if (!catalog?.length) return sortProductsByCatalogOrder(rows);
  const byCode = new Map(catalog.map((p) => [normCode(p.code), p]));
  return [...rows].sort((a, b) => {
    const codeA = normCode(a.productCode || a.code);
    const codeB = normCode(b.productCode || b.code);
    const pa = byCode.get(codeA);
    const pb = byCode.get(codeB);
    return compareProductsByCatalogOrder(
      { ...a, sortOrder: pa?.sortOrder ?? a.sortOrder, name: pa?.name ?? a.name ?? a.productName },
      { ...b, sortOrder: pb?.sortOrder ?? b.sortOrder, name: pb?.name ?? b.name ?? b.productName },
    );
  });
}
