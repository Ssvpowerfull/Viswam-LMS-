import { apiFetch } from "@/lib/api-config";

export type OttUserVideoDetail = {
  contentId: string;
  title: string;
  hasAccess: boolean;
  downloaded: boolean;
  downloadedAt: string | null;
  downloadBytes: number;
  streamViews: number;
  lastStreamedAt: string | null;
  watched: boolean;
  completed: boolean;
  progressPercent: number;
  streamProgressPercent: number | null;
  downloadProgressPercent: number | null;
  watchMinutes: number;
  lastWatchedAt: string | null;
};

export type SchoolOttUserDetail = {
  schoolId: string;
  scope: "all-time";
  user: {
    userId: string;
    role: "teacher" | "student" | "admin";
    name: string;
    username: string;
    email: string;
    lastLoginAt: string | null;
  };
  summary: {
    downloadedVideos: number;
    streamedVideos: number;
    totalStreamViews: number;
    accessibleVideos: number;
    watchedVideos: number;
    completedVideos: number;
    notStartedVideos: number;
    progressPercent: number;
    completionPercent: number;
  };
  videos: OttUserVideoDetail[];
};

export async function fetchSchoolOttUserDetail(schoolId: string, userId: string): Promise<SchoolOttUserDetail> {
  const res = await apiFetch(`/api/super-admin/ott/schools/${encodeURIComponent(schoolId)}/users/${encodeURIComponent(userId)}/usage-detail`, { cache: "no-store" });
  const body = await res.json();
  if (!res.ok || !body?.data) throw new Error(body?.message || "Could not load this login's details.");
  return body.data;
}

