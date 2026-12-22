import { API_BASE_URL } from "@/lib/api-config";
import type { DashVideo } from "@/components/desktop/StreamingDashboardShell";

type PathRow = {
  _id: string;
  title?: string;
  fileUrl?: string;
  contentChannel?: string;
  contentType?: string;
  type?: string;
  classNumber?: string;
  productCode?: string;
  createdAt?: string;
  subject?: { name?: string } | string;
};

function authHeaders(): HeadersInit {
  return {
    Authorization: `Bearer ${localStorage.getItem("authToken") || ""}`,
    "Content-Type": "application/json",
  };
}

function isPlayable(row: PathRow): boolean {
  const ch = String(row.contentChannel || "").toLowerCase();
  if (ch === "ott") return true;
  return Boolean(row.fileUrl);
}

function subjectName(row: PathRow): string | undefined {
  if (typeof row.subject === "object" && row.subject?.name) return row.subject.name;
  if (typeof row.subject === "string") return row.subject;
  return undefined;
}

/** Recent path videos for admin/teacher home — matches mobile fetchRecentPathVideos. */
export async function fetchRecentPathVideosForRole(
  role: "admin" | "teacher",
): Promise<Omit<DashVideo, "onPress">[]> {
  const base = role === "admin" ? "/api/admin/learning-paths/content" : "/api/teacher/learning-paths/content";
  try {
    const res = await fetch(`${API_BASE_URL}${base}`, { headers: authHeaders() });
    if (!res.ok) return [];
    const json = await res.json();
    const data = json.data;
    const flat: PathRow[] = [];
    if (Array.isArray(data)) {
      for (const subj of data) {
        const rows = subj.vishwamEduContent || subj.contents || [];
        for (const row of rows) {
          flat.push({
            ...row,
            classNumber: row.classNumber || subj.classNumber,
            productCode: row.productCode || subj.productCode,
            subject: subj.name ? { name: subj.name } : row.subject,
          });
        }
        if (!rows.length && subj._id) {
          flat.push(subj as PathRow);
        }
      }
    }
    return flat
      .filter(isPlayable)
      .sort((a, b) => +new Date(b.createdAt || 0) - +new Date(a.createdAt || 0))
      .slice(0, 12)
      .map((row) => ({
        id: String(row._id),
        title: row.title ?? '',
        subjectName: subjectName(row),
        productCode: row.productCode,
      }));
  } catch {
    return [];
  }
}
