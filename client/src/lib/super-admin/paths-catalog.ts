import { sortByCatalogOrder } from "@/lib/catalog-order";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import { fetchProducts } from "@/lib/products";
import { fetchChannelContent, type CatalogRow } from "@/lib/super-admin/content-catalog";

function resolvePathRowProductCode(row: CatalogRow): string {
  const direct = String(row.productCode || "").trim();
  if (direct) return direct;
  const sub = row.subject;
  if (sub && typeof sub === "object") {
    const fromSubject = String(sub.productCode || "").trim();
    if (fromSubject) return fromSubject;
  }
  return "";
}

function mapChannelRow(row: CatalogRow): LearningPathContentRow {
  const subject =
    row.subject && typeof row.subject === "object"
      ? row.subject
      : row.subjectName
        ? { name: row.subjectName }
        : row.subject
          ? { name: String(row.subject) }
          : undefined;
  const productCode = resolvePathRowProductCode(row) || row.productCode;
  const classNumber =
    row.classNumber != null
      ? String(row.classNumber)
      : subject && typeof subject === "object" && subject.classNumber != null
        ? String(subject.classNumber)
        : undefined;
  return {
    _id: String(row._id),
    title: row.title,
    type: row.type,
    fileUrl: row.fileUrl,
    classNumber,
    productCode,
    contentChannel: row.contentChannel,
    catalogOrder: row.catalogOrder,
    createdAt: row.createdAt,
    topic: row.topic,
    pathTopicFolderId: row.pathTopicFolderId ? String(row.pathTopicFolderId) : undefined,
    subject,
  };
}

/** Super-admin paths catalog — learning_path + OTT channel content merged. */
export async function loadSuperAdminPathsCatalog(): Promise<LearningPathContentRow[]> {
  const [learningPathRows, ottRows] = await Promise.all([
    fetchChannelContent("learning_path"),
    fetchChannelContent("ott"),
  ]);
  return sortByCatalogOrder([...learningPathRows, ...ottRows].map(mapChannelRow));
}

export function catalogRowsForProduct(
  rows: LearningPathContentRow[],
  productCode: string,
): LearningPathContentRow[] {
  const code = String(productCode || "").trim().toUpperCase();
  if (!code) return rows;
  return rows.filter((row) => String(row.productCode || "").trim().toUpperCase() === code);
}

export function isOttCatalogRow(row: LearningPathContentRow): boolean {
  return String(row.contentChannel || "").toLowerCase() === "ott";
}

export function isContentStudioPathRow(row: LearningPathContentRow): boolean {
  return String(row.contentChannel || "").toLowerCase() === "learning_path";
}
