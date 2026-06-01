import { getSubjectsForClass, type Product } from './products';

function plainSubject(name: string): string {
  return name.replace(/\s*\([^)]*\)\s*/g, '').trim();
}

function subjectMatch(db: string, catalog: string): boolean {
  const a = plainSubject(db).toLowerCase();
  const b = catalog.toLowerCase();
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

export type SubjectSlot = { id: string; label: string; key: string };

/** Unique chip keys — avoids duplicate React keys when several catalog names map to one subject row. */
export function buildSubjectSlots(
  product: Product | null,
  classNum: string,
  subjects: { _id: string; name: string; classNumber?: string }[],
): SubjectSlot[] {
  if (!product || !classNum) return [];
  const seenIds = new Set<string>();
  const slots: SubjectSlot[] = [];
  getSubjectsForClass(product, classNum).forEach((name, index) => {
    const row = subjects.find(
      (s) =>
        String(s.classNumber) === classNum && subjectMatch(s.name, name),
    );
    const id = row?._id ? String(row._id) : '';
    if (!id || seenIds.has(id)) return;
    seenIds.add(id);
    slots.push({ id, label: name, key: `${id}-${index}-${name}` });
  });
  return slots;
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
