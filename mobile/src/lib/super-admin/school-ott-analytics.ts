import { saFetch } from './fetch';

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

export async function fetchSchoolsOttUsageAnalytics(): Promise<SchoolsOttUsageAnalytics | null> {
  const res = await saFetch<SchoolsOttUsageAnalytics>('/api/super-admin/ott/schools/usage-analytics');
  if (!res.ok) {
    console.warn('[fetchSchoolsOttUsageAnalytics]', res.status, res.message);
    return null;
  }
  return res.data || null;
}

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

export type SchoolOttUserUsageRow = {
  userId: string;
  role: string;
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
  totalWatchMinutes?: number;
  videosStarted?: number;
  videosCompleted?: number;
  completionRate?: number;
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

export type SchoolOttWatchLogRow = {
  userId: string;
  name: string;
  role: string;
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
  role: 'student' | 'teacher' | 'admin' | string;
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
    schoolAggregateBytesUsed?: number;
    schoolMonthlyDownloadGB?: number;
    perUserMonthlyDownloadGB?: number;
    peakUserBytesUsed?: number;
    peakQuotaUsedPercent?: number;
    activeDownloadUsers?: number;
    downloadsEnabled?: boolean;
    canDownloadMore?: boolean;
  };
  users?: SchoolOttUserUsageRow[];
  downloadedVideos: SchoolOttVideoDownload[];
  streamedVideos: SchoolOttVideoStream[];
};

export async function fetchSchoolOttUsageDetail(
  schoolId: string,
): Promise<SchoolOttUsageDetail | null> {
  const id = String(schoolId || '').trim();
  if (!id) return null;
  const res = await saFetch<SchoolOttUsageDetail>(`/api/super-admin/ott/schools/${id}/usage-detail`);
  return res.ok && res.data ? res.data : null;
}

export async function fetchSchoolOttWatchLog(
  schoolId: string,
): Promise<SchoolOttWatchLog | null> {
  const id = String(schoolId || '').trim();
  if (!id) return null;
  const res = await saFetch<SchoolOttWatchLog>(`/api/super-admin/ott/schools/${id}/watch-log`);
  return res.ok && res.data ? res.data : null;
}

export async function fetchInactiveOttUsers(
  inactiveDays: 7 | 15 = 7,
): Promise<InactiveOttUsersReport | null> {
  const days = inactiveDays === 15 ? 15 : 7;
  const res = await saFetch<InactiveOttUsersReport>(
    `/api/super-admin/ott/inactive-users?days=${days}`,
  );
  return res.ok && res.data ? res.data : null;
}

export async function resetSchoolOttQuota(
  schoolId: string,
): Promise<{ ok: boolean; message?: string }> {
  const id = String(schoolId || '').trim();
  if (!id) return { ok: false, message: 'Invalid school' };
  const res = await saFetch<{ message?: string }>(
    `/api/super-admin/ott/schools/${id}/quota/reset`,
    { method: 'POST', body: JSON.stringify({}) },
  );
  const body = res.data as { message?: string };
  return { ok: res.ok, message: body?.message || res.message };
}

export function formatDataSize(bytes: number): string {
  const n = Number(bytes) || 0;
  if (n <= 0) return '0 B';
  const gb = n / 1024 ** 3;
  if (gb >= 0.1) return `${gb.toFixed(2)} GB`;
  const mb = n / 1024 ** 2;
  if (mb >= 0.1) return `${mb.toFixed(1)} MB`;
  const kb = n / 1024;
  return `${kb.toFixed(0)} KB`;
}

export function formatQuotaUsage(
  usedBytes: number,
  quotaGB?: number,
  opts?: { mode?: 'perUser' | 'schoolTotal'; peakPercent?: number },
): { label: string; percent: number } {
  const capGB = Number(quotaGB) || 0;
  if (opts?.mode === 'schoolTotal') {
    if (capGB <= 0) {
      return { label: `${formatDataSize(usedBytes)} school total`, percent: 0 };
    }
    const percent = Math.min(100, Math.max(0, Math.round(Number(opts.peakPercent) || 0)));
    return {
      label: `${formatDataSize(usedBytes)} school · ${capGB} GB/user`,
      percent,
    };
  }
  if (capGB <= 0) {
    return { label: formatDataSize(usedBytes), percent: 0 };
  }
  const capBytes = capGB * 1024 ** 3;
  const percent = capBytes > 0 ? Math.min(100, Math.round((usedBytes / capBytes) * 100)) : 0;
  return {
    label: `${formatDataSize(usedBytes)} / ${capGB} GB`,
    percent,
  };
}

export function formatMonthKey(monthKey: string): string {
  const [y, m] = String(monthKey || '').split('-');
  if (!y || !m) return monthKey;
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
