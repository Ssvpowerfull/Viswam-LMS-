import { loadFailed } from "@/lib/http-error";
import { apiFetch } from "@/lib/api-config";
import { normalizePathTopicFolderId } from "@/lib/path-folder-id";

export type LicensedPathTopicFolder = {
  _id: string;
  productCode: string;
  name: string;
  parentFolderId?: string | null;
  sortOrder?: number;
};

/** Read-only path folder tree for school admin / teacher / student My Programs browse. */
export async function fetchLicensedPathTopicFolders(
  role: "admin" | "teacher" | "student",
  productCode?: string,
): Promise<LicensedPathTopicFolder[]> {
    const q = productCode ? `?productCode=${encodeURIComponent(productCode)}` : "";
    const res = await apiFetch(`/api/${role}/path-topic-folders${q}`, { cache: "no-store" });
    // a failed read must not look like "no folders" — that would hide every licensed video (HUI-068)
    if (!res.ok) throw loadFailed(res, "program folders");
    const json = await res.json().catch(() => ({}));
    return (Array.isArray(json?.data) ? (json.data as LicensedPathTopicFolder[]) : []).map(
      (folder) => ({
        ...folder,
        _id: String(folder._id || "").trim(),
        productCode: String(folder.productCode || "").trim(),
        parentFolderId: folder.parentFolderId
          ? normalizePathTopicFolderId(folder.parentFolderId) || null
          : null,
      }),
    );
}
