import { sortByCatalogOrder } from "@/lib/catalog-order";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import { productCodesMatchCatalog } from "@/lib/product-catalog-match";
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
    fileUrls: row.fileUrls,
    downloadUrl: row.downloadUrl,
    streamVideoId: row.streamVideoId,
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

/** Super-admin paths catalog — Content Studio (YouTube + PDFs) and OTT channel content merged. */
export async function loadSuperAdminPathsCatalog(): Promise<{
  rows: LearningPathContentRow[];
  errors: string[];
  /** True when the server rejected the curriculum channel (older backend build). */
  curriculumUnavailable: boolean;
}> {
  const [learningPath, ott, curriculum] = await Promise.all([
    fetchChannelContent("learning_path"),
    fetchChannelContent("ott"),
    fetchChannelContent("curriculum"),
  ]);

  const curriculumUnavailable = Boolean(
    curriculum.error?.toLowerCase().includes("invalid channel"),
  );

  const errors = [learningPath.error, ott.error]
    .filter((message): message is string => Boolean(message))
    .concat(
      curriculum.error && !curriculumUnavailable ? [curriculum.error] : [],
    );

  return {
    rows: sortByCatalogOrder(
      [...learningPath.rows, ...ott.rows, ...curriculum.rows].map(mapChannelRow),
    ),
    errors,
    curriculumUnavailable,
  };
}

export function catalogRowsForProduct(
  rows: LearningPathContentRow[],
  productCode: string,
  productName?: string,
): LearningPathContentRow[] {
  const code = String(productCode || "").trim();
  if (!code) return rows;
  return rows.filter((row) => {
    const rowCode = resolvePathRowProductCode(row);
    if (!rowCode) return false;
    const subjectName =
      typeof row.subject === "object" ? row.subject?.name : undefined;
    return productCodesMatchCatalog(
      code,
      rowCode,
      subjectName || productName,
      productName,
    );
  });
}

export function isOttCatalogRow(row: LearningPathContentRow): boolean {
  return String(row.contentChannel || "").toLowerCase() === "ott";
}

export function isContentStudioPathRow(row: LearningPathContentRow): boolean {
  const ch = String(row.contentChannel || "").toLowerCase();
  return ch === "learning_path" || ch === "curriculum" || !ch;
}
