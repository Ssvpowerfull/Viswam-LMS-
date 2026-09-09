import { apiFetch } from "@/lib/api-config";

import { ottProgressOutbox, ottProgressOwner } from './progress-sync';

export type OttProgressAudience = "student" | "teacher" | "admin" | "super-admin";

export type OttWatchProgressPayload = {
  watchSessionId?: string;
  sessionWatchSeconds?: number;
  watchedAt?: string;
  contentId: string;
  positionSeconds: number;
  durationSeconds: number;
  watchTimeDelta?: number;
  title?: string;
  subjectId?: string;
  playbackMode?: "stream" | "download";
};

/** Role-aware watch-progress reporter — hits /api/{audience}/ott/progress. */
export async function postOttWatchProgress(
  audience: OttProgressAudience,
  payload: OttWatchProgressPayload,
  owner: string | null = ottProgressOwner(),
): Promise<boolean> {
  if (!audience || !payload.contentId) return false;
  if (owner && payload.watchSessionId && payload.sessionWatchSeconds !== undefined && payload.watchedAt) {
    await ottProgressOutbox.enqueue({ owner, audience, payload: payload as import("./progress-outbox").QueuedWatch["payload"] });
    return true;
  }
  try {
    const res = await apiFetch(`/api/${audience}/ott/progress`, {
      method: "POST",
      keepalive: true,
      body: JSON.stringify(payload),
    });
    return res.ok;
  } catch {
    return false;
  }
}
