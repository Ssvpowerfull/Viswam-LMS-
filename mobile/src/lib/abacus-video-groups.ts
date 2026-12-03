import { abacusLevelFromStoredSubjectName } from '@/src/lib/super-admin/abacus-ott-slots';

export const ABACUS_EARLIER_CATEGORY = 'Earlier uploads';

export type AbacusCatalogSlice = { name: string; levels: string[] };

export type AbacusVideoSlotSource = {
  abacusCategory?: string;
  abacusLevel?: string;
  classNumber?: string;
  subject?: { name?: string } | string;
  subjectName?: string;
  pathTopicFolderId?: string;
  topic?: string;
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
  if (subject && typeof subject === 'object' && subject.name) return String(subject.name);
  if (typeof subject === 'string') return subject;
  return '';
}

function splitCategoryLevelLabel(value: string): { category: string; level: string } | null {
  const text = String(value || '').trim();
  const mark = text.lastIndexOf(' · ');
  if (mark <= 0) return null;
  const category = text.slice(0, mark).trim();
  const level = text.slice(mark + 3).trim();
  if (!category || !level) return null;
  return { category, level };
}

/** Stored subjects append the class, so SJ1 and SJ1_1 are the same level. */
function stripClassSuffix(value: string): string {
  return String(value || '').trim().replace(/_+\d+$/, '');
}

function sameLabel(a: string, b: string): boolean {
  return stripClassSuffix(a).toLowerCase() === stripClassSuffix(b).toLowerCase();
}

export function resolveAbacusVideoSlot(
  row: AbacusVideoSlotSource,
  catalog: AbacusCatalogSlice[] = [],
): { category: string; level: string } {
  const savedCategory = String(row.abacusCategory || '').trim();
  const savedLevel = String(row.abacusLevel || '').trim();
  if (savedCategory && savedLevel) return finishSlot(savedCategory, savedLevel, catalog);

  const classNum = String(row.classNumber || '1').trim() || '1';
  const rawName = subjectNameOf(row).split('__deleted__')[0].trim();
  let level =
    savedLevel ||
    abacusLevelFromStoredSubjectName(rawName, classNum) ||
    abacusLevelFromStoredSubjectName(rawName, '1');

  const embedded = splitCategoryLevelLabel(level || rawName);
  if (embedded) {
    return finishSlot(savedCategory || embedded.category, embedded.level, catalog);
  }

  if (!level) level = rawName || 'Level';
  if (savedCategory) return finishSlot(savedCategory, level, catalog);

  const matches = catalog.filter((category) =>
    (category.levels || []).some((name) => sameLabel(name, level)),
  );
  if (matches.length === 1) {
    const canonical = (matches[0].levels || []).find((name) => sameLabel(name, level));
    return finishSlot(matches[0].name, canonical || level, catalog);
  }
  return finishSlot(ABACUS_EARLIER_CATEGORY, level, catalog);
}

function finishSlot(
  category: string,
  level: string,
  catalog: AbacusCatalogSlice[],
): { category: string; level: string } {
  const cleanLevel = stripClassSuffix(level) || String(level || '').trim() || 'Level';
  let cleanCategory = String(category || '').trim();
  if ((!cleanCategory || cleanCategory === ABACUS_EARLIER_CATEGORY) && catalog.length === 1) {
    cleanCategory = catalog[0].name;
  }
  return { category: cleanCategory || ABACUS_EARLIER_CATEGORY, level: cleanLevel };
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

export function groupAbacusVideos<T extends AbacusVideoSlotSource>(
  rows: T[],
  catalog: AbacusCatalogSlice[] = [],
): AbacusCategoryGroup<T>[] {
  const categories = new Map<string, { label: string; levels: Map<string, { label: string; items: T[] }> }>();

  for (const row of rows) {
    const slot = resolveAbacusVideoSlot(row, catalog);
    const categoryKey = stripClassSuffix(slot.category).toLowerCase();
    const levelKey = stripClassSuffix(slot.level).toLowerCase();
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

export type AbacusLearnerLevel<T> = {
  key: string;
  label: string;
  items: T[];
};

/** One card per folder the school created. A single level is not a second folder. */
export type AbacusLearnerFolder<T> = {
  key: string;
  label: string;
  items: T[];
  levels: AbacusLearnerLevel<T>[];
};

function folderLabel(row: AbacusVideoSlotSource): string {
  return String(row.topic || '').trim() || 'Folder';
}

/** Same folder name, or an unlabeled copy, is one folder. */
function collapseNamedFolders<T>(folders: AbacusLearnerFolder<T>[]): AbacusLearnerFolder<T>[] {
  const merged: AbacusLearnerFolder<T>[] = [];
  for (const folder of folders) {
    const hit = merged.find(
      (item) =>
        item.label !== 'Folder' &&
        folder.label !== 'Folder' &&
        sameLabel(item.label, folder.label),
    );
    if (hit) {
      hit.items.push(...folder.items);
      continue;
    }
    merged.push({ ...folder, items: [...folder.items], levels: [...folder.levels] });
  }
  const named = merged.filter((folder) => folder.label !== 'Folder');
  const unlabeled = merged.filter((folder) => folder.label === 'Folder');
  if (named.length === 1 && unlabeled.length) {
    named[0].items.push(...unlabeled.flatMap((folder) => folder.items));
    return named.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
  }
  return merged.sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

function mergeIntoGroup<T extends AbacusVideoSlotSource>(
  group: AbacusCategoryGroup<T>,
  items: T[],
) {
  if (!items.length) return;
  if (group.levels.length === 1) {
    group.levels[0].items.push(...items);
    group.videoCount += items.length;
    return;
  }
  const level = group.levels[0];
  if (level) {
    level.items.push(...items);
    group.videoCount += items.length;
    return;
  }
  group.levels.push({ key: `${group.key}::videos`, label: group.label, items: [...items] });
  group.videoCount += items.length;
}

/**
 * "Earlier uploads" and a level that was stored as its own folder
 * (SJ1 next to Star Juniors · SJ1) fold back into the folder that was created.
 */
function collapseStrayFolders<T extends AbacusVideoSlotSource>(
  groups: AbacusCategoryGroup<T>[],
  catalog: AbacusCatalogSlice[],
): AbacusCategoryGroup<T>[] {
  const catalogNames = new Set(catalog.map((category) => category.name.trim().toLowerCase()));
  let list = groups.map((group) => ({
    ...group,
    levels: group.levels.map((level) => ({ ...level, items: [...level.items] })),
  }));

  const earlier = list.find((group) => group.label === ABACUS_EARLIER_CATEGORY);
  const real = list.filter((group) => group.label !== ABACUS_EARLIER_CATEGORY);
  if (earlier && real.length === 1) {
    mergeIntoGroup(real[0], earlier.levels.flatMap((level) => level.items));
    list = real;
  }

  let changed = true;
  while (changed) {
    changed = false;
    for (const group of list) {
      if (group.label === ABACUS_EARLIER_CATEGORY) continue;
      if (catalogNames.has(group.label.trim().toLowerCase())) continue;
      const parents = list.filter(
        (other) =>
          other !== group && other.levels.some((level) => sameLabel(level.label, group.label)),
      );
      if (parents.length !== 1) continue;
      mergeIntoGroup(parents[0], group.levels.flatMap((level) => level.items));
      list = list.filter((item) => item !== group);
      changed = true;
      break;
    }
  }
  return list;
}

/**
 * Learner browse for Abacus videos.
 * Path folders the studio created stay as those folders. Unmatched rows join
 * the only folder instead of opening an "Earlier uploads" folder. A category
 * with one level opens straight to the videos.
 */
export function abacusLearnerFolders<T extends AbacusVideoSlotSource>(
  rows: T[],
  catalog: AbacusCatalogSlice[] = [],
): AbacusLearnerFolder<T>[] {
  const assigned = rows.filter((row) => String(row.pathTopicFolderId || '').trim());
  if (assigned.length) {
    const onlyId =
      new Set(assigned.map((row) => String(row.pathTopicFolderId).trim())).size === 1
        ? String(assigned[0].pathTopicFolderId).trim()
        : '';
    const map = new Map<string, { label: string; items: T[] }>();
    const loose: T[] = [];
    for (const row of rows) {
      const id = String(row.pathTopicFolderId || '').trim() || onlyId;
      if (!id) {
        loose.push(row);
        continue;
      }
      const bucket = map.get(id) || { label: folderLabel(row), items: [] };
      const label = folderLabel(row);
      if (label !== 'Folder') bucket.label = label;
      bucket.items.push(row);
      map.set(id, bucket);
    }
    const first = map.values().next().value;
    if (first && loose.length) first.items.push(...loose);
    return collapseNamedFolders(
      [...map.entries()].map(([key, folder]) => ({
        key,
        label: folder.label,
        items: folder.items,
        levels: [],
      })),
    );
  }

  const grouped = collapseStrayFolders(groupAbacusVideos(rows, catalog), catalog);
  const earlier = grouped.find((group) => group.label === ABACUS_EARLIER_CATEGORY);
  const real = grouped.filter((group) => group.label !== ABACUS_EARLIER_CATEGORY);

  const folders: AbacusLearnerFolder<T>[] = [];
  const primary = real.length === 1 ? real[0] : null;
  for (const group of grouped) {
    if (group === earlier && primary) continue;
    const levels = group.levels.map((level) => ({
      key: level.key,
      label: level.label,
      items: [...level.items] as T[],
    }));
    if (group === primary && earlier) {
      const extra = earlier.levels.flatMap((level) => level.items) as T[];
      if (levels.length === 1) levels[0].items.push(...extra);
      else if (levels.length > 1) levels[0].items.push(...extra);
      else levels.push({ key: `${group.key}::videos`, label: group.label, items: extra });
    }
    if (levels.length <= 1) {
      const onlyLevel = levels[0];
      folders.push({
        key: group.key,
        label:
          group.label === ABACUS_EARLIER_CATEGORY && onlyLevel?.label
            ? onlyLevel.label
            : group.label,
        items: levels.flatMap((level) => level.items),
        levels: [],
      });
    } else {
      folders.push({ key: group.key, label: group.label, items: [], levels });
    }
  }
  return folders;
}
