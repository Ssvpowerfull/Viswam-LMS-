import { apiFetch } from "@/lib/api-config";

export type OttLastVideoRef = {
  contentId: string;
  title: string;
  at: string;
};

export type SchoolOttUsageRow = {
  schoolId: string;
  schoolName: string;
  products?: string[];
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
  streamHistoryIncomplete?: boolean;
  streamHistoryNote?: string | null;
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
  streamHistoryIncomplete?: boolean;
  streamHistoryNote?: string | null;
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
  /** Average % watched among users who started this video (not diluted by the whole roster). */
  avgPercentWatched?: number;
  viewerCount?: number;
};

export type SchoolOttVideoStream = {
  contentId: string;
  title: string;
  streamViews: number;
  lastStreamedAt?: string;
  avgPercentWatched?: number;
  viewerCount?: number;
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
  streamHistoryIncomplete?: boolean;
  streamHistoryNote?: string | null;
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
  role: "student" | "teacher" | "admin" | string;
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
  apkWatchMinutes?: number;
  exeWatchMinutes?: number;
  webWatchMinutes?: number;
  videosStarted: number;
  videosCompleted: number;
  completionRate: number;
  /** Calendar days in the report month with ≥10 min OTT watch time. */
  daysActiveOver10Min?: number;
  lastWatchedTitle?: string;
  lastWatchedAt?: string | null;
  assignedClass?: {
    classNumber?: string;
    section?: string;
    name?: string;
  } | null;
  classAndSection?: string;
  subjects?: string[];
  products?: string[];
};

export type SchoolOttUsersUsage = {
  schoolId: string;
  monthKey: string;
  users: SchoolOttUserUsageRow[];
};

export type SchoolOttWatchLogRow = {
  userId: string;
  name: string;
  role: "student" | "teacher" | "admin" | string;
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

export type InactiveOttUserRow = {
  userId: string;
  role: "student" | "teacher" | "admin" | string;
  name: string;
  email: string;
  username?: string;
  schoolId: string;
  schoolName: string;
  lastActiveAt?: string | null;
  lastLoginAt?: string | null;
  daysInactive?: number | null;
  neverActive?: boolean;
};

export type InactiveOttUsersReport = {
  inactiveDays: number;
  since: string;
  totalEnrolled: number;
  inactiveCount: number;
  users: InactiveOttUserRow[];
};

/** UTC calendar month key matching backend `currentMonthKey` (YYYY-MM). */
export function currentOttMonthKey(date = new Date()): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `${y}-${m}`;
}

function withMonthQuery(path: string, monthKey?: string): string {
  const key = String(monthKey || "").trim();
  if (!key) return path;
  const sep = path.includes("?") ? "&" : "?";
  return `${path}${sep}monthKey=${encodeURIComponent(key)}`;
}

export async function fetchSchoolsOttUsageAnalytics(
  monthKey?: string,
): Promise<{ data: SchoolsOttUsageAnalytics | null; error?: string }> {
  try {
    const res = await apiFetch(withMonthQuery("/api/super-admin/ott/schools/usage-analytics", monthKey));
    if (!res.ok) {
      const json = (await res.json().catch(() => ({}))) as { message?: string; code?: string };
      const message =
        json?.code === "SUPER_ADMIN_MODULE_DENIED"
          ? "This login does not have Usage Report permission yet. Ask the owner to grant Analytics, then sign in again."
          : json?.message || `Could not load analytics (HTTP ${res.status}).`;
      return { data: null, error: message };
    }
    const json = await res.json();
    return { data: (json?.data as SchoolsOttUsageAnalytics) || null };
  } catch {
    return { data: null, error: "Could not reach the server. Check your connection and try again." };
  }
}

export async function fetchSchoolOttUsageDetail(
  schoolId: string,
  monthKey?: string,
): Promise<SchoolOttUsageDetail | null> {
  const id = String(schoolId || "").trim();
  if (!id) return null;
  try {
    const res = await apiFetch(withMonthQuery(`/api/super-admin/ott/schools/${id}/usage-detail`, monthKey));
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as SchoolOttUsageDetail) || null;
  } catch {
    return null;
  }
}

export async function fetchSchoolOttUsersUsage(
  schoolId: string,
  monthKey?: string,
): Promise<SchoolOttUsersUsage | null> {
  const id = String(schoolId || "").trim();
  if (!id) return null;
  try {
    const res = await apiFetch(withMonthQuery(`/api/super-admin/ott/schools/${id}/users-usage`, monthKey));
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as SchoolOttUsersUsage) || null;
  } catch {
    return null;
  }
}

export async function fetchSchoolOttWatchLog(
  schoolId: string,
  monthKey?: string,
): Promise<SchoolOttWatchLog | null> {
  const id = String(schoolId || "").trim();
  if (!id) return null;
  try {
    const res = await apiFetch(withMonthQuery(`/api/super-admin/ott/schools/${id}/watch-log`, monthKey));
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as SchoolOttWatchLog) || null;
  } catch {
    return null;
  }
}

export async function resetSchoolOttQuota(
  schoolId: string,
  monthKey?: string,
): Promise<{ ok: boolean; message?: string }> {
  const id = String(schoolId || "").trim();
  if (!id) return { ok: false, message: "Invalid school" };
  try {
    const body: { monthKey?: string } = {};
    const key = String(monthKey || "").trim();
    if (key) body.monthKey = key;
    const res = await apiFetch(`/api/super-admin/ott/schools/${id}/quota/reset`, {
      method: "POST",
      body: JSON.stringify(body),
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, message: json?.message };
  } catch {
    return { ok: false, message: "Reset failed" };
  }
}

export async function fetchInactiveOttUsers(
  inactiveDays: 7 | 15 = 7,
): Promise<InactiveOttUsersReport | null> {
  const days = inactiveDays === 15 ? 15 : 7;
  try {
    const res = await apiFetch(`/api/super-admin/ott/inactive-users?days=${days}`);
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as InactiveOttUsersReport) || null;
  } catch {
    return null;
  }
}

export type DailyLoginRow = {
  userId: string;
  role: "student" | "teacher" | "admin" | string;
  name: string;
  username: string;
  email: string;
  schoolId: string;
  schoolName: string;
  loggedInAt: string | null;
  loginCount: number;
};

export type DailyLoginReport = {
  date: string;
  timezone: string;
  userCount: number;
  studentCount: number;
  teacherCount: number;
  schoolLoginCount: number;
  users: DailyLoginRow[];
};

export function todayLoginReportDate(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

export async function fetchDailyLoginReport(date: string): Promise<DailyLoginReport | null> {
  const day = String(date || "").trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  try {
    const res = await apiFetch(`/api/super-admin/analytics/logins?date=${encodeURIComponent(day)}`);
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as DailyLoginReport) || null;
  } catch {
    return null;
  }
}

export type AbacusPracticeSnapshot = {
  mode: string;
  category: string;
  levelName: string;
  score: number;
  total: number;
  timeTakenSeconds: number | null;
  at: string | null;
};

export type AbacusUsageUserRow = {
  userId: string;
  role: string;
  name: string;
  username: string;
  email: string;
  digitalActiveTime: string;
  physicalActiveTime: string;
  tutorialWatchTime: string;
  tutorialWatchSeconds: number;
  otherAbacusTime: string;
  otherAbacusSeconds: number;
  digitalSessionCount: number;
  physicalSessionCount: number;
  apkTime: string;
  exeTime: string;
  lastActiveAt: string | null;
  digitalAttempts: number;
  physicalAttempts: number;
  digitalLatest: AbacusPracticeSnapshot | null;
  physicalLatest: AbacusPracticeSnapshot | null;
};

export type AbacusUsageReport = {
  schoolId: string;
  schoolName: string;
  schoolCode: string;
  from: string;
  to: string;
  timezone: string;
  userCount: number;
  activeUsers: number;
  digitalActiveTime: string;
  physicalActiveTime: string;
  tutorialWatchTime: string;
  digitalAttempts: number;
  physicalAttempts: number;
  users: AbacusUsageUserRow[];
};

export async function fetchAbacusUsageReport(
  schoolId: string,
  from: string,
  to: string,
): Promise<AbacusUsageReport | null> {
  if (!schoolId) return null;
  const params = new URLSearchParams({ schoolId, from, to });
  try {
    const res = await apiFetch(`/api/super-admin/analytics/abacus?${params.toString()}`);
    if (!res.ok) return null;
    const json = await res.json();
    return (json?.data as AbacusUsageReport) || null;
  } catch {
    return null;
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
