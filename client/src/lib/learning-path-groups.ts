import { extractPeriodNumber, sortLearningPathContentRows } from "@/lib/catalog-order";
import type { Product } from "@/lib/products";
import { sortProductsByCatalogOrder, normalizeProductCode } from "@/lib/products";
import { matchPlatformProductCatalog, productCodesMatchCatalog } from "@/lib/product-catalog-match";

export type LearningPathContentRow = {
  _id: string;
  title?: string;
  type?: string;
  fileUrl?: string;
  fileUrls?: string[];
  youtubeUrl?: string;
  downloadUrl?: string;
  streamVideoId?: string;
  classNumber?: string;
  productCode?: string;
  contentChannel?: string;
  catalogOrder?: number;
  createdAt?: string;
  chapter?: string;
  module?: string;
  topic?: string;
  pathTopicFolderId?: string;
  abacusCategory?: string;
  abacusLevel?: string;
  subject?: { _id?: string; name?: string; classNumber?: string; productCode?: string } | string;
};

export type LearningPathSegmentGrouping = "chapter" | "unit";

/** EEL uses units; other products use chapters. */
export function learningPathSegmentGrouping(
  productCode?: string,
  productName?: string,
): LearningPathSegmentGrouping {
  const hay = `${productCode || ""} ${productName || ""}`.toLowerCase();
  if (/\beel\b/.test(hay) || hay.includes("experiential english") || hay.includes("english learning")) {
    return "unit";
  }
  return "chapter";
}

/** First chapter index from "Chapter 1", "Chapter-1(1.3 & 1.4)", etc. */
function extractChapterNumber(value: string): string {
  const t = String(value || "").trim();
  if (!t) return "";
  const match = t.match(/Chapter[\s-]*(\d+)/i);
  if (match?.[1]) return match[1];
  if (/^\d{1,2}$/.test(t)) return t;
  return "";
}

/** First unit index from "Unit 1", "Unit-1", etc. */
function extractUnitNumber(value: string): string {
  const t = String(value || "").trim();
  if (!t) return "";
  const match = t.match(/Unit[\s-]*(\d+)/i);
  if (match?.[1]) return match[1];
  if (/^\d{1,2}$/.test(t)) return t;
  return "";
}

/** True when super-admin set an explicit chapter/unit name on the content row. */
export function learningPathHasExplicitChapter(row: LearningPathContentRow): boolean {
  return Boolean(String(row.chapter || "").trim());
}

/** Infer chapter/unit index from title when the chapter field is empty (not for Period lessons). */
function inferSegmentKeyFromTitle(
  row: LearningPathContentRow,
  grouping: LearningPathSegmentGrouping,
): string {
  const title = String(row.title || "").trim();
  if (!title || extractPeriodNumber(title) !== null) return "";

  if (grouping === "unit") {
    return extractUnitNumber(title) || extractChapterNumber(title);
  }
  return extractChapterNumber(title);
}

/** Row belongs in a chapter/unit folder — explicit field or Chapter-N in title (Period titles stay direct). */
export function learningPathUsesChapterGrouping(
  row: LearningPathContentRow,
  grouping: LearningPathSegmentGrouping = "chapter",
): boolean {
  if (learningPathHasExplicitChapter(row)) return true;
  return Boolean(inferSegmentKeyFromTitle(row, grouping));
}

function chapterKeyFromField(
  fromField: string,
  grouping: LearningPathSegmentGrouping,
): string {
  if (grouping === "unit") {
    const fromUnitField = extractUnitNumber(fromField);
    if (fromUnitField) return fromUnitField;
    const fromChapterField = extractChapterNumber(fromField);
    if (fromChapterField) return fromChapterField;
    return `custom::${fromField.toLowerCase()}`;
  }

  const fromChapterField = extractChapterNumber(fromField);
  if (fromChapterField) return fromChapterField;
  return `custom::${fromField.toLowerCase()}`;
}

/** Stable chapter/unit key — chapter field first, else Chapter-N / Unit-N in title. */
export function learningPathChapterKey(
  row: LearningPathContentRow,
  grouping: LearningPathSegmentGrouping = "chapter",
): string {
  const fromField = String(row.chapter || "").trim();
  if (fromField) return chapterKeyFromField(fromField, grouping);

  const fromTitle = inferSegmentKeyFromTitle(row, grouping);
  if (!fromTitle) return "";
  if (/^\d+$/.test(fromTitle)) return fromTitle;
  return `custom::${fromTitle.toLowerCase()}`;
}

/** Human label for chapter/unit groups. */
export function learningPathChapterLabel(
  row: LearningPathContentRow,
  grouping: LearningPathSegmentGrouping = "chapter",
): string {
  const fromField = String(row.chapter || "").trim();
  if (fromField) {
    if (grouping === "unit") {
      const unitNumber = extractUnitNumber(fromField) || extractChapterNumber(fromField);
      if (unitNumber) return `Unit ${unitNumber}`;
      if (/^unit/i.test(fromField)) return fromField;
      return fromField;
    }

    const chapterNumber = extractChapterNumber(fromField);
    if (chapterNumber) return `Chapter ${chapterNumber}`;
    if (/^chapter/i.test(fromField)) return fromField;
    return fromField;
  }

  const title = String(row.title || "").trim();
  if (!title || extractPeriodNumber(title) !== null) return "";

  if (grouping === "unit") {
    const unitNumber = extractUnitNumber(title) || extractChapterNumber(title);
    if (unitNumber) return `Unit ${unitNumber}`;
  } else {
    const chapterNumber = extractChapterNumber(title);
    if (chapterNumber) return `Chapter ${chapterNumber}`;
  }
  return "";
}

function plainSubjectName(name: string): string {
  return String(name || "")
    .replace(/\s*\([^)]*\)\s*/g, "")
    .trim();
}

export function learningPathSubjectName(row: LearningPathContentRow): string {
  if (typeof row.subject === "object" && row.subject?.name) {
    return plainSubjectName(row.subject.name);
  }
  if (typeof row.subject === "string") return plainSubjectName(row.subject);
  return "";
}

/** Resolve product line from row or populated subject (legacy rows often omit productCode). */
export function resolvePathRowProductCode(row: LearningPathContentRow): string {
  const direct = String(row.productCode || "").trim();
  if (direct) return direct;
  const sub = row.subject;
  if (sub && typeof sub === "object") {
    const fromSubject = String(sub.productCode || "").trim();
    if (fromSubject) return fromSubject;
  }
  return "";
}

export function groupLearningPathsByProduct(
  items: LearningPathContentRow[],
  products: Product[],
  options?: { keepEmpty?: boolean },
): { code: string; label: string; items: LearningPathContentRow[] }[] {
  const ordered = sortProductsByCatalogOrder(products);
  const list = ordered.map((p) => p.code).filter(Boolean);
  if (!list.length) return [];
  return list
    .map((code) => {
      const label = ordered.find((p) => p.code === code)?.name || code;
      const filtered = items.filter((row) => {
        const rowCode = resolvePathRowProductCode(row);
        const subjectName =
          typeof row.subject === "object" ? row.subject?.name : undefined;
        if (!rowCode) {
          if (ordered.length === 1) return code === ordered[0].code;
          const inferred = matchPlatformProductCatalog(undefined, subjectName);
          if (inferred) {
            const groupCatalog = matchPlatformProductCatalog(code);
            return groupCatalog?.key === inferred.key;
          }
          return false;
        }
        return productCodesMatchCatalog(code, rowCode, subjectName);
      });
      return { code, label, items: sortLearningPathContentRows(filtered) };
    })
    .filter((group) => options?.keepEmpty || group.items.length > 0);
}

export type LearningPathTopicGroup = {
  key: string;
  label: string;
  subtitle: string;
  items: LearningPathContentRow[];
};

function classSortValue(classNum: string): number {
  const n = parseInt(classNum, 10);
  return Number.isNaN(n) ? Number.MAX_SAFE_INTEGER : n;
}

/** Group product content by class (Class 1, Class 2 …) for class-wise drill-down. */
export function groupLearningPathsByClass(
  items: LearningPathContentRow[],
): LearningPathTopicGroup[] {
  const map = new Map<string, LearningPathContentRow[]>();
  for (const row of items) {
    const classNum = String(row.classNumber || "").trim();
    const key = classNum || "general";
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  return Array.from(map.entries())
    .map(([key, classItems]) => {
      const classNum = String(classItems[0]?.classNumber || "").trim();
      const subjects = new Set(
        classItems.map((row) => learningPathSubjectName(row) || "General"),
      );
      const itemLabel = `${classItems.length} item${classItems.length === 1 ? "" : "s"}`;
      const subjectLabel = `${subjects.size} subject${subjects.size === 1 ? "" : "s"}`;
      const sorted = sortLearningPathContentRows(classItems);
      return {
        key,
        label: classNum ? `Class ${classNum}` : "General",
        subtitle: `${subjectLabel} · ${itemLabel}`,
        items: sorted,
      };
    })
    .sort((a, b) => {
      const ca = classSortValue(String(a.items[0]?.classNumber || ""));
      const cb = classSortValue(String(b.items[0]?.classNumber || ""));
      if (ca !== cb) return ca - cb;
      return a.label.localeCompare(b.label, undefined, { numeric: true });
    });
}

/** Group class content by subject (Mathematics, Science, English …). */
export function groupLearningPathsBySubject(
  items: LearningPathContentRow[],
): LearningPathTopicGroup[] {
  const map = new Map<string, LearningPathContentRow[]>();
  for (const row of items) {
    const subject = learningPathSubjectName(row) || "General";
    const key = subject.toLowerCase();
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  return Array.from(map.entries())
    .map(([key, subjectItems]) => {
      const subject = learningPathSubjectName(subjectItems[0]) || "General";
      const chapterCount = new Set(
        subjectItems
          .map((row) => learningPathChapterKey(row))
          .filter(Boolean),
      ).size;
      const chapterLabel =
        chapterCount > 0
          ? `${chapterCount} chapter${chapterCount === 1 ? "" : "s"}`
          : `${subjectItems.length} item${subjectItems.length === 1 ? "" : "s"}`;
      return {
        key,
        label: subject,
        subtitle: `${chapterLabel} · ${subjectItems.length} item${subjectItems.length === 1 ? "" : "s"}`,
        items: sortLearningPathContentRows(subjectItems),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

function sortChapterGroups(groups: LearningPathTopicGroup[]): LearningPathTopicGroup[] {
  return [...groups].sort((a, b) => {
    const na = parseInt(a.key, 10);
    const nb = parseInt(b.key, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
    const aCustom = a.key.startsWith("custom::");
    const bCustom = b.key.startsWith("custom::");
    if (!aCustom && bCustom) return -1;
    if (aCustom && !bCustom) return 1;
    return a.label.localeCompare(b.label, undefined, { numeric: true });
  });
}

/** Group subject content by chapter/unit (explicit field or Chapter-N in title). */
export function groupLearningPathsByChapter(
  items: LearningPathContentRow[],
  grouping: LearningPathSegmentGrouping = "chapter",
): LearningPathTopicGroup[] {
  const map = new Map<string, LearningPathContentRow[]>();
  for (const row of items) {
    if (!learningPathUsesChapterGrouping(row, grouping)) continue;
    const key = learningPathChapterKey(row, grouping);
    if (!key) continue;
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  const groups = Array.from(map.entries()).map(([key, chapterItems]) => {
    const sample = chapterItems[0];
    return {
      key,
      label: learningPathChapterLabel(sample, grouping) || key,
      subtitle: `${chapterItems.length} item${chapterItems.length === 1 ? "" : "s"}`,
      items: sortLearningPathContentRows(chapterItems),
    };
  });

  return sortChapterGroups(groups);
}

/** Split subject items: no chapter → show directly; with chapter → chapter drill-down. */
export function splitSubjectContentByChapter(
  items: LearningPathContentRow[],
  grouping: LearningPathSegmentGrouping = "chapter",
): { directItems: LearningPathContentRow[]; chapterGroups: LearningPathTopicGroup[] } {
  const directItems: LearningPathContentRow[] = [];
  const chaptered: LearningPathContentRow[] = [];
  for (const row of items) {
    if (learningPathUsesChapterGrouping(row, grouping)) chaptered.push(row);
    else directItems.push(row);
  }
  return {
    directItems: sortLearningPathContentRows(directItems),
    chapterGroups: groupLearningPathsByChapter(chaptered, grouping),
  };
}

export function groupLearningPathsByTopic(
  items: LearningPathContentRow[],
): LearningPathTopicGroup[] {
  const map = new Map<string, LearningPathContentRow[]>();
  for (const row of items) {
    const folderId = String(row.pathTopicFolderId || "").trim();
    if (folderId) {
      const list = map.get(`folder::${folderId}`) || [];
      list.push(row);
      map.set(`folder::${folderId}`, list);
      continue;
    }
    const subject = learningPathSubjectName(row) || "General";
    const classNum = String(row.classNumber || "").trim();
    const key = classNum ? `${classNum}::${subject.toLowerCase()}` : subject.toLowerCase();
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  return Array.from(map.entries())
    .map(([key, topicItems]) => {
      const sample = topicItems[0];
      const folderId = String(sample?.pathTopicFolderId || "").trim();
      if (folderId) {
        const folderName = String(sample?.topic || "").trim() || "Folder";
        const countLabel = `${topicItems.length} item${topicItems.length === 1 ? "" : "s"}`;
        return {
          key,
          label: folderName,
          subtitle: countLabel,
          items: sortLearningPathContentRows(topicItems),
        };
      }
      const subject = learningPathSubjectName(sample) || "General";
      const classNum = String(sample.classNumber || "").trim();
      const countLabel = `${topicItems.length} item${topicItems.length === 1 ? "" : "s"}`;
      return {
        key,
        label: subject,
        subtitle: classNum ? `Class ${classNum} · ${countLabel}` : countLabel,
        items: sortLearningPathContentRows(topicItems),
      };
    })
    .sort((a, b) => {
      const folderA = String(a.items[0]?.pathTopicFolderId || "");
      const folderB = String(b.items[0]?.pathTopicFolderId || "");
      if (folderA && folderB) return a.label.localeCompare(b.label, undefined, { numeric: true });
      const classA = String(a.items[0]?.classNumber || "");
      const classB = String(b.items[0]?.classNumber || "");
      const na = parseInt(classA, 10);
      const nb = parseInt(classB, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
      return a.label.localeCompare(b.label, undefined, { numeric: true });
    });
}

export type PathTopicFolderRef = {
  _id: string;
  productCode?: string;
  name: string;
  sortOrder?: number;
};

/** Group by super-admin folders; includes empty folders and legacy rows without a folder. */
export function groupLearningPathsByPathFolder(
  items: LearningPathContentRow[],
  folders: PathTopicFolderRef[],
): LearningPathTopicGroup[] {
  const byFolder = new Map<string, LearningPathContentRow[]>();
  const legacy: LearningPathContentRow[] = [];

  for (const row of items) {
    const folderId = String(row.pathTopicFolderId || "").trim();
    if (folderId) {
      const list = byFolder.get(folderId) || [];
      list.push(row);
      byFolder.set(folderId, list);
    } else {
      legacy.push(row);
    }
  }

  const sortedFolders = [...folders].sort((a, b) => {
    const oa = typeof a.sortOrder === "number" ? a.sortOrder : 0;
    const ob = typeof b.sortOrder === "number" ? b.sortOrder : 0;
    if (oa !== ob) return oa - ob;
    return a.name.localeCompare(b.name, undefined, { numeric: true });
  });

  const result: LearningPathTopicGroup[] = sortedFolders.map((folder) => {
    const topicItems = byFolder.get(String(folder._id)) || [];
    const countLabel = `${topicItems.length} item${topicItems.length === 1 ? "" : "s"}`;
    return {
      key: `folder::${folder._id}`,
      label: folder.name,
      subtitle: countLabel,
      items: sortLearningPathContentRows(topicItems),
    };
  });

  if (legacy.length) {
    result.push(...groupLearningPathsByTopic(legacy));
  }

  return result;
}
