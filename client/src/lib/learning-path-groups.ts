import { sortByCatalogOrder } from "@/lib/catalog-order";
import type { Product } from "@/lib/products";

export type LearningPathContentRow = {
  _id: string;
  title?: string;
  type?: string;
  fileUrl?: string;
  fileUrls?: string[];
  classNumber?: string;
  productCode?: string;
  contentChannel?: string;
  catalogOrder?: number;
  createdAt?: string;
  chapter?: string;
  module?: string;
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

function extractChapterFromTitle(title: string): string {
  return extractChapterNumber(title);
}

function extractUnitFromTitle(title: string): string {
  return extractUnitNumber(title);
}

/** Stable chapter/unit key for grouping (numeric when possible). */
export function learningPathChapterKey(
  row: LearningPathContentRow,
  grouping: LearningPathSegmentGrouping = "chapter",
): string {
  const fromField = String(row.chapter || "").trim();
  if (grouping === "unit") {
    const fromUnitField = extractUnitNumber(fromField);
    if (fromUnitField) return fromUnitField;
    const fromUnitTitle = extractUnitFromTitle(row.title || "");
    if (fromUnitTitle) return fromUnitTitle;
    const fromChapterField = extractChapterNumber(fromField);
    if (fromChapterField) return fromChapterField;
    const fromChapterTitle = extractChapterFromTitle(row.title || "");
    return fromChapterTitle || "general";
  }
  const fromChapterField = extractChapterNumber(fromField);
  if (fromChapterField) return fromChapterField;
  const fromTitle = extractChapterFromTitle(row.title || "");
  return fromTitle || "general";
}

/** Human label for chapter/unit groups, e.g. "Chapter 1" or "Unit 1". */
export function learningPathChapterLabel(
  row: LearningPathContentRow,
  grouping: LearningPathSegmentGrouping = "chapter",
): string {
  if (grouping === "unit") {
    const unitNumber =
      extractUnitNumber(row.chapter || "") ||
      extractUnitFromTitle(row.title || "") ||
      extractChapterNumber(row.chapter || "") ||
      extractChapterFromTitle(row.title || "");
    if (unitNumber) return `Unit ${unitNumber}`;

    const fromField = String(row.chapter || "").trim();
    if (fromField) {
      if (/^unit/i.test(fromField)) return fromField;
      return fromField;
    }
    return "Unit";
  }

  const chapterNumber =
    extractChapterNumber(row.chapter || "") || extractChapterFromTitle(row.title || "");
  if (chapterNumber) return `Chapter ${chapterNumber}`;

  const fromField = String(row.chapter || "").trim();
  if (fromField) {
    if (/^chapter/i.test(fromField)) return fromField;
    return fromField;
  }
  return "General";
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
  const list = products.map((p) => p.code).filter(Boolean);
  if (!list.length) return [];
  return list
    .map((code) => {
      const label = products.find((p) => p.code === code)?.name || code;
      const filtered = items.filter((row) => resolvePathRowProductCode(row) === code);
      return { code, label, items: sortByCatalogOrder(filtered) };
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
      const sorted = [...classItems].sort((a, b) => {
        const sa = learningPathSubjectName(a) || "General";
        const sb = learningPathSubjectName(b) || "General";
        const cmp = sa.localeCompare(sb, undefined, { numeric: true });
        if (cmp !== 0) return cmp;
        return (a.catalogOrder ?? 0) - (b.catalogOrder ?? 0);
      });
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
      const chapters = new Set(subjectItems.map((row) => learningPathChapterKey(row)));
      const chapterCount = chapters.has("general") ? chapters.size - 1 : chapters.size;
      const chapterLabel = `${chapterCount || 1} chapter${chapterCount === 1 ? "" : "s"}`;
      return {
        key,
        label: subject,
        subtitle: `${chapterLabel} · ${subjectItems.length} item${subjectItems.length === 1 ? "" : "s"}`,
        items: sortByCatalogOrder(subjectItems),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

/** Group subject content by chapter (or unit for EEL). */
export function groupLearningPathsByChapter(
  items: LearningPathContentRow[],
  grouping: LearningPathSegmentGrouping = "chapter",
): LearningPathTopicGroup[] {
  const map = new Map<string, LearningPathContentRow[]>();
  for (const row of items) {
    const key = learningPathChapterKey(row, grouping);
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  return Array.from(map.entries())
    .map(([key, chapterItems]) => {
      const sample = chapterItems[0];
      const label =
        key === "general"
          ? grouping === "unit"
            ? "Unit"
            : "Other content"
          : learningPathChapterLabel(sample, grouping);
      return {
        key,
        label,
        subtitle: `${chapterItems.length} item${chapterItems.length === 1 ? "" : "s"}`,
        items: sortByCatalogOrder(chapterItems),
      };
    })
    .sort((a, b) => {
      const na = parseInt(a.key, 10);
      const nb = parseInt(b.key, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
      if (a.key === "general") return 1;
      if (b.key === "general") return -1;
      return a.label.localeCompare(b.label, undefined, { numeric: true });
    });
}

export function groupLearningPathsByTopic(
  items: LearningPathContentRow[],
): LearningPathTopicGroup[] {
  const map = new Map<string, LearningPathContentRow[]>();
  for (const row of items) {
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
      const subject = learningPathSubjectName(sample) || "General";
      const classNum = String(sample.classNumber || "").trim();
      const countLabel = `${topicItems.length} item${topicItems.length === 1 ? "" : "s"}`;
      return {
        key,
        label: subject,
        subtitle: classNum ? `Class ${classNum} · ${countLabel}` : countLabel,
        items: sortByCatalogOrder(topicItems),
      };
    })
    .sort((a, b) => {
      const classA = String(a.items[0]?.classNumber || "");
      const classB = String(b.items[0]?.classNumber || "");
      const na = parseInt(classA, 10);
      const nb = parseInt(classB, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
      return a.label.localeCompare(b.label, undefined, { numeric: true });
    });
}
