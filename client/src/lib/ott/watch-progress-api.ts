import { apiFetch } from "@/lib/api-config";

export type OttProgressAudience = "student" | "teacher" | "admin" | "super-admin";

export type OttWatchProgressPayload = {
  contentId: string;
  positionSeconds: number;
  durationSeconds: number;
  watchTimeDelta?: number;
  title?: string;
  subjectId?: string;
};

/** Role-aware watch-progress reporter — hits /api/{audience}/ott/progress. */
export async function postOttWatchProgress(
  audience: OttProgressAudience,
  payload: OttWatchProgressPayload,
): Promise<boolean> {
  if (!audience || !payload.contentId) return false;
  try {
    const res = await apiFetch(`/api/${audience}/ott/progress`, {
      method: "POST",
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}
