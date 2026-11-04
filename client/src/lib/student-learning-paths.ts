import { API_BASE_URL } from "@/lib/api-config";
import { getAuthToken } from "@/lib/auth-utils";
import { sortLearningPathContentRows } from "@/lib/catalog-order";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import { normalizePathTopicFolderId } from "@/lib/path-folder-id";

function subjectNameFromRow(row: LearningPathContentRow, fallback = ""): string {
  const sub = row.subject;
  if (typeof sub === "object" && sub?.name) return String(sub.name);
  if (typeof sub === "string" && sub.trim()) return sub.trim();
  return fallback;
}

let inflightStudentRows: Promise<LearningPathContentRow[]> | null = null;

export async function fetchStudentLearningPathRows(): Promise<LearningPathContentRow[]> {
  if (inflightStudentRows) return inflightStudentRows;

  inflightStudentRows = (async () => {
    const token = getAuthToken();
    if (!token) return [];

    const res = await fetch(`${API_BASE_URL}/api/student/learning-paths/content`, {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      cache: "no-store",
    });
    if (!res.ok) return [];

    const json = await res.json().catch(() => ({}));
    const rows = json.data || json || [];
    if (!Array.isArray(rows)) return [];

    return sortLearningPathContentRows(
      rows.map((row: LearningPathContentRow & { contentType?: string; id?: string }) => ({
        _id: String(row._id || row.id),
        title: row.title,
        type: row.type || row.contentType,
        fileUrl: row.fileUrl,
        fileUrls: row.fileUrls,
        classNumber:
          row.classNumber ||
          (typeof row.subject === "object" ? row.subject?.classNumber : undefined),
        productCode:
          row.productCode ||
          (typeof row.subject === "object" ? row.subject?.productCode : undefined),
        contentChannel: row.contentChannel,
        chapter: row.chapter,
        module: row.module,
        topic: row.topic,
        abacusCategory: row.abacusCategory,
        abacusLevel: row.abacusLevel,
        pathTopicFolderId: normalizePathTopicFolderId(row.pathTopicFolderId),
        catalogOrder: row.catalogOrder,
        createdAt: row.createdAt,
        subject: { name: subjectNameFromRow(row) },
      })),
    );
  })().finally(() => {
    inflightStudentRows = null;
  });

  return inflightStudentRows;
}
