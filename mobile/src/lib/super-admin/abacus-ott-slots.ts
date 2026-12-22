import type { AbacusCategory } from '@/src/lib/abacus/types';
import { normalizeClassNumber } from '@/src/lib/super-admin/products';
import { fetchAbacusCatalog, sanitizeAbacusCatalog } from '@/src/lib/abacus/admin';
import { extractPlainSubjectName, resolveCatalogSubjectName } from '@/src/lib/subject-names';

export type AbacusOttChip = { id: string; label: string; key: string };

/** Internal curriculum slot - level subjects are stored per class; OTT uses slot 1. */
export const ABACUS_OTT_CURRICULUM_CLASS = '1';

export function sortAbacusOttClassNumbers(classNums: string[]): string[] {
  return [...new Set(classNums.map((n) => String(n).trim()).filter(Boolean))].sort(
    (a, b) => Number(a) - Number(b),
  );
}

/** Level portion of stored Abacus subject name (e.g. SJ1_4 → SJ1). */
export function abacusLevelFromStoredSubjectName(name: string, classNum: string): string {
  const base = String(name || '').split('__deleted__')[0].trim();
  const suffix = `_${String(classNum).trim()}`;
  if (base.endsWith(suffix)) return base.slice(0, -suffix.length);
  return '';
}

export function isAbacusOttProduct(productCode?: string, productName?: string): boolean {
  return /abacus/i.test(`${productCode || ''} ${productName || ''}`);
}

export function abacusOttSubjectName(level: string, classNum: string, category = ''): string {
  const lvl = String(level).trim();
  const cn = String(classNum).trim();
  const cat = String(category || '').trim();
  if (cat) return `${cat} · ${lvl}_${cn}`;
  return `${lvl}_${cn}`;
}

export function resolveAbacusOttSubjectId(
  subjects: { _id: string; name: string; classNumber?: string }[],
  level: string,
  classNum: string = ABACUS_OTT_CURRICULUM_CLASS,
  category = '',
): string {
  if (!classNum || !level) return '';
  const cn = String(classNum).trim();
  const lvl = String(level).trim();
  const cat = String(category || '').trim();
  const stored = abacusOttSubjectName(lvl, cn, cat);
  const row = subjects.find((s) => {
    if (normalizeClassNumber(String(s.classNumber ?? '')) !== cn) return false;
    if (s.name === stored) return true;
    if (cat) return false;
    return abacusLevelFromStoredSubjectName(s.name, cn).toLowerCase() === lvl.toLowerCase();
  });
  return row?._id || '';
}

export function buildAbacusCategoryChips(catalog: AbacusCategory[]): AbacusOttChip[] {
  return sanitizeAbacusCatalog(catalog).map((c) => ({
    id: c.name,
    label: c.name,
    key: `abacus-cat-${c.name}`,
  }));
}

export function buildAbacusLevelChips(
  catalog: AbacusCategory[],
  category: string,
): AbacusOttChip[] {
  const cat = sanitizeAbacusCatalog(catalog).find(
    (c) => c.name.toLowerCase() === String(category || '').trim().toLowerCase(),
  );
  return (cat?.levels || []).map((level) => ({
    id: level,
    label: level,
    key: `abacus-lvl-${category}-${level}`,
  }));
}

export function abacusOttSelectionLabel(category: string, level: string): string {
  if (!category && !level) return '';
  if (!level) return category;
  if (!category) return level;
  return `${category} · ${level}`;
}

export async function loadAbacusOttCatalog(): Promise<AbacusCategory[]> {
  try {
    return sanitizeAbacusCatalog(await fetchAbacusCatalog());
  } catch {
    return [];
  }
}

export function abacusLevelLabelFromSubjectName(
  subjectName: string,
  classNum: string = ABACUS_OTT_CURRICULUM_CLASS,
): string {
  const fromStored = abacusLevelFromStoredSubjectName(subjectName, classNum);
  if (fromStored) return fromStored;
  return extractPlainSubjectName(subjectName);
}

export function formatAbacusOttCatalogLabel(
  subjectName: string,
  catalog: AbacusCategory[],
  classNum: string = ABACUS_OTT_CURRICULUM_CLASS,
  saved?: { abacusCategory?: string; abacusLevel?: string },
): string {
  const savedCategory = String(saved?.abacusCategory || '').trim();
  const savedLevel = String(saved?.abacusLevel || '').trim();
  if (savedCategory && savedLevel) return `${savedCategory} · ${savedLevel}`;

  const level = abacusLevelLabelFromSubjectName(subjectName, classNum);
  if (!level) return subjectName;
  const embedded = level.lastIndexOf(' · ');
  if (embedded > 0) return level;

  const matches = sanitizeAbacusCatalog(catalog).filter((c) =>
    (c.levels || []).some((l) => l.toLowerCase() === level.toLowerCase()),
  );
  if (matches.length === 1) return `${matches[0].name} · ${level}`;
  return level;
}

export function catalogItemMatchesAbacusFilter(
  item: {
    subjectName?: string;
    title?: string;
    subject?: { name?: string } | string | null;
    abacusCategory?: string;
    abacusLevel?: string;
  },
  subjectFilter: string,
  catalog: AbacusCategory[],
): boolean {
  if (subjectFilter === 'all') return true;
  const label = formatAbacusOttCatalogLabel(resolveCatalogSubjectName(item), catalog, ABACUS_OTT_CURRICULUM_CLASS, item);
  return label.toLowerCase() === subjectFilter.toLowerCase();
}

export function uniqueAbacusCatalogFilterLabels(labels: Iterable<string>): string[] {
  const byKey = new Map<string, string>();
  for (const raw of labels) {
    const label = String(raw || '').trim();
    if (!label) continue;
    const key = label.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, label);
  }
  return [...byKey.values()].sort((a, b) => a.localeCompare(b));
}
