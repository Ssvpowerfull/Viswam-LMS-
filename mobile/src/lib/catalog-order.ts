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

/** Match backend compareContentCatalogOrder - lower catalogOrder first, then createdAt. */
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

/** Learning-path rows - super-admin catalogOrder first; title heuristics only for legacy rows. */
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

// Sorting runs over thousands of rows several times per screen. Comparators
// that re-run regexes and `new Date()` per comparison (n·log n times) froze the
// JS thread for seconds - so precompute each row's sort key once, then sort.
type ContentSortKey = {
  order: number;
  period: number | null;
  seq: number | null;
  createdAt: number;
  title: string;
};

function contentSortKey(row: CatalogOrderRow): ContentSortKey {
  const rawOrder = row?.catalogOrder;
  return {
    order: typeof rawOrder === 'number' && rawOrder > 0 ? rawOrder : 0,
    period: periodFromRow(row),
    seq: sequenceFromRow(row),
    createdAt: row?.createdAt ? new Date(row.createdAt).getTime() : 0,
    title: String(row?.title || ''),
  };
}

function compareKeysCatalogOrder(a: ContentSortKey, b: ContentSortKey): number {
  if (a.order > 0 && b.order > 0 && a.order !== b.order) return a.order - b.order;
  if (a.order > 0 && b.order === 0) return -1;
  if (a.order === 0 && b.order > 0) return 1;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.title.localeCompare(b.title, undefined, { numeric: true });
}

function compareKeysLearningPathOrder(a: ContentSortKey, b: ContentSortKey): number {
  if (a.order > 0 || b.order > 0) return compareKeysCatalogOrder(a, b);

  if (a.period !== null && b.period !== null && a.period !== b.period) return a.period - b.period;
  if (a.period !== null && b.period === null) return -1;
  if (a.period === null && b.period !== null) return 1;

  if (a.seq !== null && b.seq !== null && a.seq !== b.seq) return a.seq - b.seq;
  if (a.seq !== null && b.seq === null) return -1;
  if (a.seq === null && b.seq !== null) return 1;

  return compareKeysCatalogOrder(a, b);
}

function sortWithPrecomputedKeys<T extends CatalogOrderRow>(
  items: T[],
  compare: (a: ContentSortKey, b: ContentSortKey) => number,
): T[] {
  return items
    .map((item) => ({ item, key: contentSortKey(item) }))
    .sort((a, b) => compare(a.key, b.key))
    .map((entry) => entry.item);
}

export function sortByCatalogOrder<T extends CatalogOrderRow>(items: T[]): T[] {
  return sortWithPrecomputedKeys(items, compareKeysCatalogOrder);
}

export function sortLearningPathContentRows<T extends CatalogOrderRow>(items: T[]): T[] {
  return sortWithPrecomputedKeys(items, compareKeysLearningPathOrder);
}

function videoChapterLabel(row?: { chapter?: string | null } | null): string {
  return String(row?.chapter || '').trim().replace(/\s+/g, ' ');
}

function videoChapterSequence(label: string): number | null {
  if (!label) return null;
  const named = label.match(/\b(?:chapter|unit|ch)\b[\s:\-–—]*(\d+)/i);
  const leading = named?.[1] ? null : label.match(/^(\d{1,3})\b/);
  const raw = named?.[1] || leading?.[1];
  if (!raw) return null;
  const n = parseInt(raw, 10);
  return Number.isNaN(n) ? null : n;
}

/** Video catalogue: Chapter 1, Chapter 2, … then title inside each chapter. */
export function compareVideosByChapter(a: CatalogOrderRow, b: CatalogOrderRow): number {
  const ca = videoChapterLabel(a);
  const cb = videoChapterLabel(b);
  if (Boolean(ca) !== Boolean(cb)) return ca ? -1 : 1;
  if (ca || cb) {
    const na = videoChapterSequence(ca);
    const nb = videoChapterSequence(cb);
    if (na !== null && nb !== null && na !== nb) return na - nb;
    if (na !== null && nb === null) return -1;
    if (na === null && nb !== null) return 1;
    const nameCmp = ca.localeCompare(cb, undefined, { numeric: true, sensitivity: 'base' });
    if (nameCmp !== 0) return nameCmp;
  }
  const titleCmp = String(a?.title || '').localeCompare(String(b?.title || ''), undefined, {
    numeric: true,
    sensitivity: 'base',
  });
  if (titleCmp !== 0) return titleCmp;
  const oa = typeof a?.catalogOrder === 'number' && a.catalogOrder > 0 ? a.catalogOrder : 0;
  const ob = typeof b?.catalogOrder === 'number' && b.catalogOrder > 0 ? b.catalogOrder : 0;
  if (oa !== ob) return oa - ob;
  const ta = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
  const tb = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
  return ta - tb;
}

export function sortVideosByChapter<T extends CatalogOrderRow>(items: T[]): T[] {
  return [...items].sort(compareVideosByChapter);
}

export function videoCatalogChapterLabel(chapter?: string | null): string {
  const name = String(chapter || '').trim().replace(/\s+/g, ' ');
  return name || 'Other videos';
}

/** True when this row starts a new chapter group. Hidden when no row has a chapter. */
export function videoCatalogShowsChapterHeader<T extends { chapter?: string | null }>(
  items: T[],
  index: number,
): boolean {
  if (!items.some((row) => String(row.chapter || '').trim())) return false;
  const current = videoCatalogChapterLabel(items[index]?.chapter).toLowerCase();
  if (index <= 0) return true;
  return current !== videoCatalogChapterLabel(items[index - 1]?.chapter).toLowerCase();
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
