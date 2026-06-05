import { apiFetch } from '@/src/lib/api';

const CLIENT = 'mobile';

export type OttAudience = 'student' | 'admin';
export type OttCatalogItem = {
  _id: string;
  title?: string;
  fileUrl?: string;
  thumbnailUrl?: string;
  duration?: number;
  size?: number;
  classNumber?: string;
};

export type OttQuotaStatus = {
  monthKey: string;
  schoolMonthlyDownloadGB: number;
  studentMonthlyDownloadGB: number | null;
  schoolBytesUsed: number;
  studentBytesUsed: number;
  schoolBytesRemaining: number;
  studentBytesRemaining: number | null;
  canDownloadMore: boolean;
  downloadsEnabled: boolean;
};

export type OttDownloadRecord = {
  _id: string;
  contentId: string;
  title: string;
  fileUrl: string;
  thumbnailUrl?: string;
  duration?: number;
  bytes: number;
  monthKey: string;
  locked: boolean;
};

export async function fetchOttCatalogMobile(
  audience: OttAudience = 'student',
): Promise<OttCatalogItem[]> {
  const path =
    audience === 'admin'
      ? '/api/admin/curriculum/channel-content?channel=ott'
      : `/api/student/asli-prep-content?type=Video&channel=ott&client=${CLIENT}`;
  const res = await apiFetch<{ success?: boolean; data?: OttCatalogItem[] }>(path);
  const body = res.data as { data?: OttCatalogItem[] };
  if (!res.ok || !Array.isArray(body?.data)) return [];
  return body.data
    .filter((row) => {
      const url = String(row.fileUrl || '');
      return !url.includes('youtube.com') && !url.includes('youtu.be');
    })
    .map((row) => ({
      _id: String(row._id),
      title: row.title,
      fileUrl: row.fileUrl,
      thumbnailUrl: row.thumbnailUrl,
      duration: row.duration,
      size: row.size,
      classNumber: row.classNumber,
    }));
}

/** School admin: resolve download via API (validates file exists, maps CDN URLs). */
export async function requestAdminOttDownload(contentId: string) {
  return apiFetch<{
    success?: boolean;
    data?: { downloadUrl?: string; bytes?: number; title?: string };
    message?: string;
    code?: string;
  }>('/api/admin/ott/downloads/request', {
    method: 'POST',
    body: JSON.stringify({ contentId }),
  });
}
export async function fetchOttQuota(
  audience: OttAudience = 'student',
): Promise<OttQuotaStatus | null> {
  const path = audience === 'admin' ? '/api/admin/ott/quota' : '/api/student/ott/quota';
  const res = await apiFetch<{ success?: boolean; data?: OttQuotaStatus }>(path);
  const body = res.data as { data?: OttQuotaStatus };
  return res.ok && body?.data ? body.data : null;
}

export async function fetchAdminOttRestrictions() {
  return apiFetch<{ success?: boolean; data?: Record<string, unknown> }>('/api/admin/ott/restrictions');
}

export async function fetchOttDownloads(): Promise<OttDownloadRecord[]> {
  const res = await apiFetch<{ success?: boolean; data?: OttDownloadRecord[] }>(
    '/api/student/ott/downloads',
  );
  const body = res.data as { data?: (OttDownloadRecord & { contentId?: string })[] };
  if (!res.ok || !Array.isArray(body?.data)) return [];
  return body.data.map((row) => ({
    ...row,
    contentId: String(row.contentId || row._id),
  }));
}

export async function requestOttDownload(contentId: string) {
  return apiFetch<{
    success?: boolean;
    data?: {
      alreadyDownloaded?: boolean;
      downloadUrl?: string;
      bytes?: number;
      content?: OttCatalogItem;
    };
    message?: string;
    code?: string;
  }>('/api/student/ott/downloads/request', {
    method: 'POST',
    body: JSON.stringify({ contentId }),
  });
}

export async function confirmOttDownload(contentId: string, bytes: number) {
  return apiFetch('/api/student/ott/downloads/confirm', {
    method: 'POST',
    body: JSON.stringify({ contentId, bytes }),
  });
}
