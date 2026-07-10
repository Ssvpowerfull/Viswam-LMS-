import { API_BASE_URL } from "@/lib/api-config";

export type LicensedPathTopicFolder = {
  _id: string;
  productCode: string;
  name: string;
  parentFolderId?: string | null;
  sortOrder?: number;
};

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("authToken");
  return {
    Authorization: `Bearer ${token || ""}`,
    "Content-Type": "application/json",
  };
}

/** Read-only path folder tree for school admin / teacher My Programs browse. */
export async function fetchLicensedPathTopicFolders(
  role: "admin" | "teacher",
  productCode?: string,
): Promise<LicensedPathTopicFolder[]> {
  try {
    const q = productCode ? `?productCode=${encodeURIComponent(productCode)}` : "";
    const res = await fetch(`${API_BASE_URL}/api/${role}/path-topic-folders${q}`, {
      headers: authHeaders(),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok) return [];
    return Array.isArray(json?.data) ? (json.data as LicensedPathTopicFolder[]) : [];
  } catch {
    return [];
  }
}
