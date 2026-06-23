import { saFetch } from './fetch';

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
  totalStreams: number;
  watchMinutes: number;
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
  };
  schools: SchoolOttUsageRow[];
};

export async function fetchSchoolsOttUsageAnalytics(): Promise<SchoolsOttUsageAnalytics | null> {
  const res = await saFetch<SchoolsOttUsageAnalytics>('/api/super-admin/ott/schools/usage-analytics');
  return res.ok && res.data ? res.data : null;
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
  };
  quota?: {
    monthKey?: string;
    schoolBytesUsed?: number;
    schoolMonthlyDownloadGB?: number;
  };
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

export function formatMonthKey(monthKey: string): string {
  const [y, m] = String(monthKey || '').split('-');
  if (!y || !m) return monthKey;
  const date = new Date(Number(y), Number(m) - 1, 1);
  return date.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
}
