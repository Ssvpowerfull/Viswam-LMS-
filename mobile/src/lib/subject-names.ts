/** Subject name helpers — aligned with client/src/lib/subject-names.ts */

export function extractPlainSubjectName(name: string): string {
  const base = String(name || '').split('__deleted__')[0].trim();
  const cleaned = base.replace(/\s*\([^)]*\)\s*/g, '').trim();
  const match = cleaned.match(/^(.+?)_\d+$/i);
  return match ? match[1].trim() : cleaned;
}

export function normalizeSubjectDisplayKey(name: string): string {
  const plain = extractPlainSubjectName(name || '').trim().toLowerCase();
  if (plain === 'bio' || plain === 'biology') return 'biology';
  if (plain === 'math' || plain === 'maths' || plain === 'mat' || plain === 'mathematics') {
    return 'math';
  }
  if (plain === 'eng' || plain === 'english') return 'english';
  return plain;
}

export function subjectNameMatchesFilter(rowName: string, subjectFilter: string): boolean {
  if (subjectFilter === 'all') return true;
  return normalizeSubjectDisplayKey(rowName) === normalizeSubjectDisplayKey(subjectFilter);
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
  if (subj && typeof subj === 'object' && 'name' in subj) {
    const name = String(subj.name || '').trim();
    if (name) return name;
  }
  if (typeof subj === 'string' && subj.trim()) return subj.trim();
  return inferSubjectFromVideoTitle(item.title || '');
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
