export type CatalogOrderRow = {
  catalogOrder?: number | null;
  createdAt?: string | Date | null;
  title?: string | null;
  chapter?: string | null;
  module?: string | null;
};

/** Period index from titles like "Period -6", "period-4", "Period 1". */
export function extractPeriodNumber(value?: string | null): number | null {
  const t = String(value || "").trim();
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

  const t = String(value || "").trim();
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
  const oa = typeof a?.catalogOrder === "number" && a.catalogOrder > 0 ? a.catalogOrder : 0;
  const ob = typeof b?.catalogOrder === "number" && b.catalogOrder > 0 ? b.catalogOrder : 0;
  if (oa > 0 && ob > 0 && oa !== ob) return oa - ob;
  if (oa > 0 && ob === 0) return -1;
  if (oa === 0 && ob > 0) return 1;
  const ta = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
  const tb = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (ta !== tb) return ta - tb;
  return String(a?.title || "").localeCompare(String(b?.title || ""), undefined, {
    numeric: true,
  });
}

/** Learning-path rows — super-admin catalogOrder first; title heuristics only for legacy rows. */
export function compareLearningPathContentOrder(
  a: CatalogOrderRow,
  b: CatalogOrderRow,
): number {
  const oa = typeof a?.catalogOrder === "number" && a.catalogOrder > 0 ? a.catalogOrder : 0;
  const ob = typeof b?.catalogOrder === "number" && b.catalogOrder > 0 ? b.catalogOrder : 0;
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

function videoChapterLabel(row?: { chapter?: string | null } | null): string {
  return String(row?.chapter || "").trim().replace(/\s+/g, " ");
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
    const nameCmp = ca.localeCompare(cb, undefined, { numeric: true, sensitivity: "base" });
    if (nameCmp !== 0) return nameCmp;
  }
  const titleCmp = String(a?.title || "").localeCompare(String(b?.title || ""), undefined, {
    numeric: true,
    sensitivity: "base",
  });
  if (titleCmp !== 0) return titleCmp;
  return compareCatalogOrder(a, b);
}

export function sortVideosByChapter<T extends CatalogOrderRow>(items: T[]): T[] {
  return [...items].sort(compareVideosByChapter);
}

export function videoCatalogChapterLabel(chapter?: string | null): string {
  const name = String(chapter || "").trim().replace(/\s+/g, " ");
  return name || "Other videos";
}

/** True when this row starts a new chapter group. Hidden when no row has a chapter. */
export function videoCatalogShowsChapterHeader<T extends { chapter?: string | null }>(
  items: T[],
  index: number,
): boolean {
  if (!items.some((row) => String(row.chapter || "").trim())) return false;
  const current = videoCatalogChapterLabel(items[index]?.chapter).toLowerCase();
  if (index <= 0) return true;
  return current !== videoCatalogChapterLabel(items[index - 1]?.chapter).toLowerCase();
}
