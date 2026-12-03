import { apiFetch } from "@/lib/api-config";
import { isDesktopApp } from "@/lib/is-desktop-app";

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
  /** APK sends mobile, the Windows EXE sends desktop, the browser sends web. */
  clientPlatform?: "mobile" | "desktop" | "web";
};

/** Role-aware watch-progress reporter — hits /api/{audience}/ott/progress. */
export async function postOttWatchProgress(
  audience: OttProgressAudience,
  payload: OttWatchProgressPayload,
  owner: string | null = ottProgressOwner(),
): Promise<boolean> {
  if (!audience || !payload.contentId) return false;
  const body = {
    ...payload,
    clientPlatform: payload.clientPlatform || (isDesktopApp() ? "desktop" : "web"),
  };
  if (owner && payload.watchSessionId && payload.sessionWatchSeconds !== undefined && payload.watchedAt) {
    try {
      await ottProgressOutbox.enqueue({ owner, audience, payload: body as import("./progress-outbox").QueuedWatch["payload"] });
      return true;
    } catch (error) {
      // Storage unavailable (private mode, quota): still deliver this heartbeat directly.
      console.warn("OTT watch outbox unavailable; sending directly:", error);
    }
  }
  try {
    const res = await apiFetch(`/api/${audience}/ott/progress`, {
      method: "POST",
      keepalive: true,
      body: JSON.stringify(body),
    });
    return res.ok;
  } catch {
    return false;
  }
}
