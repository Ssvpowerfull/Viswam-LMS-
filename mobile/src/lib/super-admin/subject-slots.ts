import {
  getProductCatalogTags,
  getSubjectsForClass,
  type Product,
} from './products';

export function extractPlainSubjectName(name: string): string {
  const base = String(name || '').split('__deleted__')[0].trim();
  const match = base.match(/^(.+?)_\d+$/);
  return match ? match[1] : base;
}

export function catalogSubjectMatches(dbPlain: string, catalogName: string): boolean {
  const a = dbPlain.toLowerCase().trim();
  const b = catalogName.toLowerCase().trim();
  if (a === b) return true;
  const alias: Record<string, string[]> = {
    maths: ['math', 'mathematics'],
    mathematics: ['maths', 'math'],
    math: ['maths', 'mathematics'],
  };
  if ((alias[b] || []).includes(a)) return true;
  if ((alias[a] || []).includes(b)) return true;
  return a.includes(b) || b.includes(a);
}

export type SubjectCurriculumSlot = {
  name: string;
  subjectId?: string;
  provisioned: boolean;
  key: string;
};

/** Catalog + provisioned subject slots — parity with web product-curriculum-panel. */
export function buildSubjectCurriculumSlots(
  product: Product | null,
  classNum: string,
  subjects: { _id: string; name: string; classNumber?: string }[],
): SubjectCurriculumSlot[] {
  if (!classNum) return [];

  const catalogNames = (() => {
    const fromClass = product ? getSubjectsForClass(product, classNum) : [];
    if (fromClass.length) return fromClass;
    const fromCatalog = getProductCatalogTags(product);
    if (fromCatalog.length) return fromCatalog;
    const names = new Set<string>();
    subjects.forEach((s) => {
      const n = extractPlainSubjectName(s.name);
      if (n) names.add(n);
    });
    return [...names];
  })();

  const provisioned = subjects.filter((s) => String(s.classNumber) === classNum);
  const slots: SubjectCurriculumSlot[] = catalogNames.map((name, index) => {
    const row = provisioned.find((s) =>
      catalogSubjectMatches(extractPlainSubjectName(s.name), name),
    );
    return {
      name,
      subjectId: row?._id,
      provisioned: !!row,
      key: `${name}-${row?._id || 'pending'}-${index}`,
    };
  });

  provisioned.forEach((s) => {
    const plain = extractPlainSubjectName(s.name);
    if (!slots.some((sl) => sl.name.toLowerCase() === plain.toLowerCase())) {
      slots.push({
        name: plain,
        subjectId: s._id,
        provisioned: true,
        key: `extra-${s._id}-${plain}`,
      });
    }
  });

  return slots;
}

/** @deprecated Use buildSubjectCurriculumSlots — returns provisioned-only chips for legacy callers. */
export type SubjectSlot = { id: string; label: string; key: string };

export function buildSubjectSlots(
  product: Product | null,
  classNum: string,
  subjects: { _id: string; name: string; classNumber?: string }[],
): SubjectSlot[] {
  return buildSubjectCurriculumSlots(product, classNum, subjects)
    .filter((s) => s.provisioned && s.subjectId)
    .map((s) => ({
      id: s.subjectId!,
      label: s.name,
      key: s.key,
    }));
}

export function dedupeChipItems<T extends { id: string; label: string; key?: string }>(
  items: T[],
): (T & { key: string })[] {
  const seen = new Set<string>();
  return items.map((item, index) => {
    const key = item.key ?? `${item.id}__${index}`;
    if (seen.has(key)) return { ...item, key: `${key}__dup${index}` };
    seen.add(key);
    return { ...item, key };
  });
}
