import { apiFetch } from "@/lib/api-config";

export type OttLastVideoRef = {
  contentId: string;
  title: string;
  at: string;
};

export type SchoolOttUsageRow = {
  schoolId: string;
  schoolName: string;
  monthKey: string;
  monthBytes: number;
  monthGB: number;
  totalBytes: number;
  totalGB: number;
  monthDownloads: number;
  totalDownloads: number;
  videosDownloaded?: number;
  videosStreamed?: number;
  totalStreams: number;
  watchMinutes: number;
  daysActiveOver10Min?: number;
  dau?: number;
  wau?: number;
  mau?: number;
  downloadQuotaGB?: number;
  perUserMonthlyDownloadGB?: number;
  peakUserBytes?: number;
  activeDownloadUsers?: number;
  downloadsEnabled?: boolean;
  quotaUsedPercent?: number;
};

export type SchoolsOttUsageAnalytics = {
  monthKey: string;
  platform: {
    monthBytes: number;
    monthGB: number;
    totalBytes: number;
    totalGB: number;
    totalDownloads: number;
    monthDownloads: number;
    totalStreams: number;
    totalWatchMinutes: number;
    daysActiveOver10Min?: number;
    dau?: number;
    wau?: number;
    mau?: number;
  };
  schools: SchoolOttUsageRow[];
};

export type SchoolOttVideoDownload = {
  contentId: string;
  title: string;
  downloadCount: number;
  totalBytes: number;
  monthDownloadCount: number;
  monthBytes: number;
  lastDownloadedAt?: string;
};

export type SchoolOttVideoStream = {
  contentId: string;
  title: string;
  streamViews: number;
  lastStreamedAt?: string;
};

export type SchoolOttUsageDetail = {
  schoolId: string;
  schoolName: string;
  monthKey: string;
  summary: {
    monthBytes: number;
    monthGB: number;
    totalBytes: number;
    totalGB: number;
    monthDownloads: number;
    totalDownloads: number;
    totalStreams: number;
    watchMinutes: number;
    uniqueDownloadedVideos: number;
    uniqueStreamedVideos: number;
    daysActiveOver10Min?: number;
    dau?: number;
    wau?: number;
    mau?: number;
    lastVideoDownloaded?: OttLastVideoRef | null;
    lastVideoStreamed?: OttLastVideoRef | null;
  };
  quota?: {
    monthKey?: string;
    schoolBytesUsed?: number;
    schoolMonthlyDownloadGB?: number;
    downloadsEnabled?: boolean;
    canDownloadMore?: boolean;
  };
  users?: SchoolOttUserUsageRow[];
  downloadedVideos: SchoolOttVideoDownload[];
  streamedVideos: SchoolOttVideoStream[];
};

export type SchoolOttUserUsageRow = {
  userId: string;
  role: "student" | "teacher" | string;
  name: string;
  email: string;
  username?: string;
  monthBytes: number;
  monthDownloadCount: number;
  allTimeBytes: number;
  allTimeDownloadCount: number;
  totalStreamViews: number;
  videosStreamed: number;
  lastLoginAt?: string | null;
  totalWatchMinutes: number;
  videosStarted: number;
  videosCompleted: number;
  completionRate: number;
  lastWatchedTitle?: string;
  lastWatchedAt?: string | null;
  assignedClass?: {
    classNumber?: string;
    section?: string;
    name?: string;
  } | null;
  classAndSection?: string;
  subjects?: string[];
};

export type SchoolOttUsersUsage = {
  schoolId: string;
  monthKey: string;
  users: SchoolOttUserUsageRow[];
};

export type SchoolOttWatchLogRow = {
  userId: string;
  name: string;
  role: "student" | "teacher" | string;
  videoTitle: string;
  contentId: string;
  watchMinutes: number;
  progressPercent: number;
  completed: boolean;
  lastWatchedAt?: string | null;
};

export type SchoolOttWatchLog = {
  schoolId: string;
  rows: SchoolOttWatchLogRow[];
};

export async function fetchSchoolsOttUsageAnalytics(): Promise<SchoolsOttUsageAnalytics | null> {
  try {
    const res = await apiFetch("/api/super-admin/ott/schools/usage-analytics");
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as SchoolsOttUsageAnalytics) || null;
  } catch {
    return null;
  }
}

export async function fetchSchoolOttUsageDetail(
  schoolId: string,
): Promise<SchoolOttUsageDetail | null> {
  const id = String(schoolId || "").trim();
  if (!id) return null;
  try {
    const res = await apiFetch(`/api/super-admin/ott/schools/${id}/usage-detail`);
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as SchoolOttUsageDetail) || null;
  } catch {
    return null;
  }
}

export async function fetchSchoolOttUsersUsage(
  schoolId: string,
): Promise<SchoolOttUsersUsage | null> {
  const id = String(schoolId || "").trim();
  if (!id) return null;
  try {
    const res = await apiFetch(`/api/super-admin/ott/schools/${id}/users-usage`);
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as SchoolOttUsersUsage) || null;
  } catch {
    return null;
  }
}

export async function fetchSchoolOttWatchLog(
  schoolId: string,
): Promise<SchoolOttWatchLog | null> {
  const id = String(schoolId || "").trim();
  if (!id) return null;
  try {
    const res = await apiFetch(`/api/super-admin/ott/schools/${id}/watch-log`);
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as SchoolOttWatchLog) || null;
  } catch {
    return null;
  }
}

export async function resetSchoolOttQuota(
  schoolId: string,
): Promise<{ ok: boolean; message?: string }> {
  const id = String(schoolId || "").trim();
  if (!id) return { ok: false, message: "Invalid school" };
  try {
    const res = await apiFetch(`/api/super-admin/ott/schools/${id}/quota/reset`, {
      method: "POST",
      body: JSON.stringify({}),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Reset failed" };
  }
}

export function formatDataSize(bytes: number): string {
  const n = Number(bytes) || 0;
  if (n <= 0) return "0 B";
  const gb = n / 1024 ** 3;
  if (gb >= 0.1) return `${gb.toFixed(2)} GB`;
  const mb = n / 1024 ** 2;
  if (mb >= 0.1) return `${mb.toFixed(1)} MB`;
  const kb = n / 1024;
  return `${kb.toFixed(0)} KB`;
}

export function formatMonthKey(monthKey: string): string {
  const [y, m] = String(monthKey || "").split("-");
  if (!y || !m) return monthKey;
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

export function formatWatch(minutes: number): string {
  const m = Number(minutes) || 0;
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}
