import { API_BASE_URL } from "@/lib/api-config";
import { getAuthToken } from "@/lib/auth-utils";
import {
  ensureRestrictionsShape,
  type OttRestrictionsPayload,
  type VideoForAccess,
} from "@/lib/ott-restrictions";

export type OttSchoolRow = {
  _id: string;
  schoolName?: string;
  name?: string;
  email?: string;
};

type OttVideoRow = {
  _id: string;
  title?: string;
  classNumber?: string;
  productCode?: string;
  subject?: string | { name?: string };
};

function authHeaders(): HeadersInit {
  return {
    Authorization: `Bearer ${getAuthToken() || ""}`,
    "Content-Type": "application/json",
  };
}

export async function fetchOttSchools(): Promise<OttSchoolRow[]> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/super-admin/ott/schools`, { headers: authHeaders() });
    if (!res.ok) return [];
    const json = await res.json().catch(() => ({}));
    return Array.isArray(json.data) ? json.data : [];
  } catch {
    return [];
  }
}

function mapOttRowsToAccessVideos(rows: OttVideoRow[]): VideoForAccess[] {
  return rows.map((v) => ({
    _id: v._id,
    title: v.title || "Untitled",
    classNumber: v.classNumber,
    subject:
      typeof v.subject === "object" && v.subject?.name
        ? { name: v.subject.name }
        : typeof v.subject === "string"
          ? { name: v.subject }
          : undefined,
  }));
}

export async function fetchSchoolOttAccessVideos(
  schoolId: string,
): Promise<{ videos: VideoForAccess[]; message?: string }> {
  try {
    const res = await fetch(
      `${API_BASE_URL}/api/super-admin/ott/schools/${encodeURIComponent(schoolId)}/access-videos`,
      { headers: authHeaders() },
    );
    const json = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { videos: [], message: json.message || "Failed to load school OTT videos" };
    }
    return {
      videos: mapOttRowsToAccessVideos(Array.isArray(json.data) ? json.data : []),
      message: json.message,
    };
  } catch {
    return { videos: [], message: "Failed to load school OTT videos" };
  }
}

export async function fetchSchoolOttRestrictions(
  schoolId: string,
): Promise<OttRestrictionsPayload | null> {
  try {
    const res = await fetch(
      `${API_BASE_URL}/api/super-admin/ott/schools/${encodeURIComponent(schoolId)}/restrictions`,
      { headers: authHeaders() },
    );
    if (!res.ok) return null;
    const json = await res.json().catch(() => ({}));
    return ensureRestrictionsShape(json.data);
  } catch {
    return null;
  }
}

export async function saveSchoolOttRestrictions(
  schoolId: string,
  payload: OttRestrictionsPayload,
): Promise<{ ok: boolean; data?: OttRestrictionsPayload; message?: string }> {
  try {
    const res = await fetch(
      `${API_BASE_URL}/api/super-admin/ott/schools/${encodeURIComponent(schoolId)}/restrictions`,
      {
        method: "PUT",
        headers: authHeaders(),
        body: JSON.stringify(payload),
      },
    );
    const json = await res.json().catch(() => ({}));
    return {
      ok: res.ok,
      data: json.data ? ensureRestrictionsShape(json.data) ?? undefined : undefined,
      message: json.message,
    };
  } catch {
    return { ok: false, message: "Save failed" };
  }
}
