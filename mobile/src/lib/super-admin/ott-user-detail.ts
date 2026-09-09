import { saFetch } from "./fetch";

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
  const res = await saFetch<SchoolOttUserDetail>(`/api/super-admin/ott/schools/${encodeURIComponent(schoolId)}/users/${encodeURIComponent(userId)}/usage-detail`);
  if (!res.ok || !res.data) throw new Error(res.message || "Could not load this login's details.");
  return res.data;
}

