/** Parse Super Admin style subject keys, e.g. Chemistry_10 → class "10", plain "Chemistry". */

export function extractClassNumberFromSubjectName(name: string): string | null {
  const base = String(name || '').split('__deleted__')[0].trim();
  const match = base.match(/_(\d+)$/);
  return match ? match[1] : null;
}

/** True when subject was soft-deleted in Super Admin (name contains __deleted__). */
export function isSoftDeletedSubjectName(name: string): boolean {
  return String(name || '').includes('__deleted__');
}

export function extractPlainSubjectName(name: string): string {
  const base = String(name || '').split('__deleted__')[0].trim();
  const match = base.match(/^(.+?)_\d+$/);
  return match ? match[1] : base;
}

/** Human-readable label for teacher cards, class rows, etc. (BIO → Biology, Biology_7 → Biology). */
export function formatSubjectDisplayLabel(name: string): string {
  const raw = (name || '').trim();
  if (!raw) return '';
  const plain = extractPlainSubjectName(raw).trim();
  const lower = plain.toLowerCase();
  const classNum = extractClassNumberFromSubjectName(raw);

  if (lower === 'bio' || lower === 'biology') {
    return classNum ? `Biology (Class ${classNum})` : 'Biology';
  }

  if (classNum && plain) {
    const titled = plain.charAt(0).toUpperCase() + plain.slice(1);
    return `${titled} (Class ${classNum})`;
  }

  return plain;
}

export function normalizeSubjectDisplayKey(name: string): string {
  const plain = extractPlainSubjectName(name || '').trim().toLowerCase();
  if (plain === 'bio' || plain === 'biology') return 'biology';
  if (plain === 'math' || plain === 'maths' || plain === 'mat' || plain === 'mathematics') {
    return 'math';
  }
  return plain;
}

export function normalizeClassFilterValue(value: string): string {
  const s = String(value || '').trim().replace(/^class\s+/i, '');
  return /^\d+$/.test(s) ? String(parseInt(s, 10)) : s.toLowerCase();
}

export function classFilterValuesMatch(a: string, b: string): boolean {
  if (!a || !b) return false;
  return normalizeClassFilterValue(a) === normalizeClassFilterValue(b);
}

export function contentMatchesClassFilter(
  item: { classNumber?: string },
  classFilter: string,
): boolean {
  if (classFilter === 'all') return true;
  const cn = item?.classNumber != null ? String(item.classNumber).trim() : '';
  return cn ? classFilterValuesMatch(cn, classFilter) : false;
}

export function subjectNameMatchesFilter(rowName: string, subjectFilter: string): boolean {
  if (subjectFilter === 'all') return true;
  return (
    normalizeSubjectDisplayKey(rowName) === normalizeSubjectDisplayKey(subjectFilter)
  );
}

/** Pull subject token from titles like "Class-7(R):Biology(Chapter-1)". */
export function inferSubjectFromVideoTitle(title: string): string {
  const t = String(title || '').trim();
  if (!t) return '';
  const colonMatch = t.match(/:([A-Za-z][A-Za-z0-9\s]*?)(?:\(|:|$|-)/);
  if (colonMatch?.[1]) return colonMatch[1].trim();
  return '';
}

export function resolveCatalogSubjectName(item: {
  subjectName?: string;
  title?: string;
  subject?: { name?: string } | string | null;
}): string {
  const direct = String(item.subjectName || '').trim();
  if (direct) return direct;
  const subj = item.subject;
  if (subj && typeof subj === "object" && "name" in subj) {
    const name = String(subj.name || "").trim();
    if (name) return name;
  }
  if (typeof subj === "string" && subj.trim()) return subj.trim();
  return inferSubjectFromVideoTitle(item.title || "");
}

export function catalogItemMatchesSubjectFilter(
  item: { subjectName?: string; title?: string; subject?: { name?: string } | string | null },
  subjectFilter: string,
): boolean {
  if (subjectFilter === 'all') return true;
  const resolved = resolveCatalogSubjectName(item);
  if (!resolved) return false;
  return subjectNameMatchesFilter(resolved, subjectFilter);
}

const CATALOG_SUBJECT_FILTER_LABELS: Record<string, string> = {
  biology: 'Biology',
  math: 'Maths',
  physics: 'Physics',
  chemistry: 'Chemistry',
  english: 'English',
};

/** Display label for OTT catalog subject filter chips. */
export function catalogSubjectFilterLabel(name: string): string {
  const plain = extractPlainSubjectName(String(name || '')).trim();
  if (!plain) return '';
  const key = normalizeSubjectDisplayKey(plain);
  if (CATALOG_SUBJECT_FILTER_LABELS[key]) return CATALOG_SUBJECT_FILTER_LABELS[key];
  if (plain.length === 1) return plain.toUpperCase();
  return plain.charAt(0).toUpperCase() + plain.slice(1).toLowerCase();
}

/** Case-insensitive unique subject labels for catalog / OTT filter dropdowns. */
export function uniqueCatalogSubjectFilterLabels(names: Iterable<string>): string[] {
  const byKey = new Map<string, string>();
  for (const raw of names) {
    const plain = extractPlainSubjectName(String(raw || '')).trim();
    if (!plain) continue;
    const key = normalizeSubjectDisplayKey(plain);
    if (!key) continue;
    if (!byKey.has(key)) byKey.set(key, catalogSubjectFilterLabel(plain));
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}

/** Stable key for deduping catalog rows (e.g. Biology_8). */
export function subjectPickerNameKey(name: string): string {
  return String(name || '').split('__deleted__')[0].trim().toLowerCase();
}

/** Uniq key for pickers: plain subject + class when name has _N suffix (Biology_8 → biology::8). */
export function subjectPickerUniqKey(name: string, code?: string): string {
  const raw = String(name || code || '')
    .split('__deleted__')[0]
    .trim();
  if (!raw) return '';
  const classNum = extractClassNumberFromSubjectName(raw);
  const plain = extractPlainSubjectName(raw).toLowerCase();
  if (classNum) return `${plain}::${classNum}`;
  return subjectPickerNameKey(raw);
}

function normalizeSubjectRecordId(id: string): string {
  const s = String(id || '').trim();
  if (/^[a-f0-9]{24}$/i.test(s)) return s.toLowerCase();
  return s;
}

/**
 * One row per Mongo id, then one row per catalog name/class (fixes duplicate Biology_8 in pickers).
 */
export function dedupeSubjectsForPicker<
  T extends { id?: string; _id?: string; name?: string; code?: string },
>(subjects: T[]): T[] {
  const byId = new Map<string, T>();
  for (const row of subjects) {
    const id = normalizeSubjectRecordId(String(row.id || row._id || ''));
    if (!id || byId.has(id)) continue;
    byId.set(id, row);
  }
  const byUniq = new Map<string, T>();
  for (const row of byId.values()) {
    const uniq = subjectPickerUniqKey(row.name || '', row.code);
    if (!uniq) {
      const id = normalizeSubjectRecordId(String(row.id || row._id || ''));
      if (id && !byUniq.has(id)) byUniq.set(id, row);
      continue;
    }
    if (!byUniq.has(uniq)) byUniq.set(uniq, row);
  }
  return [...byUniq.values()].sort((a, b) =>
    String(a.name || '').localeCompare(String(b.name || '')),
  );
}

/** Active catalog row (not soft-deleted / inactive). */
export function isActiveCatalogSubject(subject: {
  name?: string;
  isActive?: boolean;
}): boolean {
  if (subject.isActive === false) return false;
  if (isSoftDeletedSubjectName(subject.name || '')) return false;
  return true;
}

export function getSubjectClassLabel(subject: {
  name?: string;
  classNumber?: string;
}): string | null {
  if (subject.classNumber != null && String(subject.classNumber).trim() !== '') {
    return String(subject.classNumber).trim();
  }
  return extractClassNumberFromSubjectName(subject.name || '');
}

/** When Subject has no classNumber / _N suffix, use class from linked prep content (common for 11–12). */
export function inferClassNumberFromPrepContent(
  items: Array<{ classNumber?: string }> | undefined
): string | null {
  if (!items || !Array.isArray(items)) return null;
  for (const item of items) {
    const cn =
      item?.classNumber != null && String(item.classNumber).trim() !== ''
        ? String(item.classNumber).trim()
        : null;
    if (cn) return cn;
  }
  return null;
}

/** Admin Learning Paths: subject row may only have class on Content documents (e.g. Class 11 Chemistry). */
export function getLearningPathClassLabel(subject: {
  name?: string;
  classNumber?: string;
  vishwamEduContent?: Array<{ classNumber?: string }>;
}): string | null {
  const fromSubject = getSubjectClassLabel(subject);
  if (fromSubject) return fromSubject;
  return inferClassNumberFromPrepContent(subject.vishwamEduContent);
}
