import { abacusLevelFromStoredSubjectName } from "@/lib/super-admin/abacus-ott-slots";

export const ABACUS_EARLIER_CATEGORY = "Earlier uploads";

export type AbacusCatalogSlice = { name: string; levels: string[] };

export type AbacusVideoSlotSource = {
  abacusCategory?: string;
  abacusLevel?: string;
  classNumber?: string | number;
  subject?: { name?: string } | string;
  subjectName?: string;
};

export type AbacusLevelGroup<T> = {
  key: string;
  label: string;
  items: T[];
};

export type AbacusCategoryGroup<T> = {
  key: string;
  label: string;
  videoCount: number;
  levels: AbacusLevelGroup<T>[];
};

function subjectNameOf(row: AbacusVideoSlotSource): string {
  if (row.subjectName) return String(row.subjectName);
  const subject = row.subject;
  if (subject && typeof subject === "object" && subject.name) return String(subject.name);
  if (typeof subject === "string") return subject;
  return "";
}

function splitCategoryLevelLabel(value: string): { category: string; level: string } | null {
  const text = String(value || "").trim();
  const mark = text.lastIndexOf(" · ");
  if (mark <= 0) return null;
  const category = text.slice(0, mark).trim();
  const level = text.slice(mark + 3).trim();
  if (!category || !level) return null;
  return { category, level };
}

/** Category and level for one Abacus video. Older uploads only stored the level. */
export function resolveAbacusVideoSlot(
  row: AbacusVideoSlotSource,
  catalog: AbacusCatalogSlice[] = [],
): { category: string; level: string } {
  const savedCategory = String(row.abacusCategory || "").trim();
  const savedLevel = String(row.abacusLevel || "").trim();
  if (savedCategory && savedLevel) return { category: savedCategory, level: savedLevel };

  const classNum = String(row.classNumber || "1").trim() || "1";
  const rawName = subjectNameOf(row).split("__deleted__")[0].trim();
  let level =
    savedLevel ||
    abacusLevelFromStoredSubjectName(rawName, classNum) ||
    abacusLevelFromStoredSubjectName(rawName, "1");

  const embedded = splitCategoryLevelLabel(level || rawName);
  if (embedded) {
    return { category: savedCategory || embedded.category, level: embedded.level };
  }

  if (!level) level = rawName || "Level";
  if (savedCategory) return { category: savedCategory, level };

  const matches = catalog.filter((category) =>
    (category.levels || []).some((name) => name.trim().toLowerCase() === level.toLowerCase()),
  );
  if (matches.length === 1) {
    const canonical = (matches[0].levels || []).find(
      (name) => name.trim().toLowerCase() === level.toLowerCase(),
    );
    return { category: matches[0].name, level: canonical || level };
  }
  return { category: ABACUS_EARLIER_CATEGORY, level };
}

export function abacusVideoSlotLabel(
  row: AbacusVideoSlotSource,
  catalog: AbacusCatalogSlice[] = [],
): string {
  const slot = resolveAbacusVideoSlot(row, catalog);
  if (!slot.category || slot.category === ABACUS_EARLIER_CATEGORY) return slot.level;
  return `${slot.category} · ${slot.level}`;
}

function catalogIndex(names: string[], value: string): number {
  const key = value.trim().toLowerCase();
  return names.findIndex((name) => name.trim().toLowerCase() === key);
}

/** Practice category, then level, then the videos that belong to that pair. */
export function groupAbacusVideos<T extends AbacusVideoSlotSource>(
  rows: T[],
  catalog: AbacusCatalogSlice[] = [],
): AbacusCategoryGroup<T>[] {
  const categories = new Map<string, { label: string; levels: Map<string, { label: string; items: T[] }> }>();

  for (const row of rows) {
    const slot = resolveAbacusVideoSlot(row, catalog);
    const categoryKey = slot.category.toLowerCase();
    const levelKey = slot.level.toLowerCase();
    let category = categories.get(categoryKey);
    if (!category) {
      category = { label: slot.category, levels: new Map() };
      categories.set(categoryKey, category);
    }
    let level = category.levels.get(levelKey);
    if (!level) {
      level = { label: slot.level, items: [] };
      category.levels.set(levelKey, level);
    }
    level.items.push(row);
  }

  const catalogNames = catalog.map((category) => category.name);
  const groups = [...categories.entries()].map(([key, category]) => {
    const catalogCategory = catalog.find((item) => item.name.trim().toLowerCase() === key);
    const levelOrder = catalogCategory?.levels || [];
    const levels = [...category.levels.entries()]
      .map(([levelKey, level]) => ({
        key: `${key}::${levelKey}`,
        label: level.label,
        items: level.items,
      }))
      .sort((a, b) => {
        const ia = catalogIndex(levelOrder, a.label);
        const ib = catalogIndex(levelOrder, b.label);
        if (ia !== -1 || ib !== -1) {
          if (ia === -1) return 1;
          if (ib === -1) return -1;
          if (ia !== ib) return ia - ib;
        }
        return a.label.localeCompare(b.label, undefined, { numeric: true });
      });
    const videoCount = levels.reduce((sum, level) => sum + level.items.length, 0);
    return { key, label: category.label, videoCount, levels };
  });

  groups.sort((a, b) => {
    const aEarlier = a.label === ABACUS_EARLIER_CATEGORY;
    const bEarlier = b.label === ABACUS_EARLIER_CATEGORY;
    if (aEarlier !== bEarlier) return aEarlier ? 1 : -1;
    const ia = catalogIndex(catalogNames, a.label);
    const ib = catalogIndex(catalogNames, b.label);
    if (ia !== -1 || ib !== -1) {
      if (ia === -1) return 1;
      if (ib === -1) return -1;
      if (ia !== ib) return ia - ib;
    }
    return a.label.localeCompare(b.label, undefined, { numeric: true });
  });

  return groups;
}
