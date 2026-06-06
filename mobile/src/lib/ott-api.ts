import { apiFetch } from '@/src/lib/api';

const CLIENT = 'mobile';

export type OttAudience = 'student' | 'admin' | 'teacher';

export type OttCatalogItem = {
  _id: string;
  title?: string;
  fileUrl?: string;
  thumbnailUrl?: string;
  duration?: number;
  size?: number;
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
};

export type OttQuotaStatus = {
  monthKey: string;
  schoolMonthlyDownloadGB: number;
  userMonthlyDownloadGB?: number;
  schoolAggregateBytesUsed?: number;
  studentMonthlyDownloadGB: number | null;
  schoolBytesUsed: number;
  studentBytesUsed: number;
  schoolBytesRemaining: number;
  studentBytesRemaining: number | null;
  canDownloadMore: boolean;
  downloadsEnabled: boolean;
  teacherBytesUsed?: number;
  adminBytesUsed?: number;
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

function quotaPath(audience: OttAudience): string {
  if (audience === 'admin') return '/api/admin/ott/quota';
  if (audience === 'teacher') return '/api/teacher/ott/quota';
  return '/api/student/ott/quota';
}

function catalogPath(audience: OttAudience): string {
  if (audience === 'admin') return '/api/admin/curriculum/channel-content?channel=ott';
  if (audience === 'teacher') return '/api/teacher/ott/catalog';
  return `/api/student/asli-prep-content?type=Video&channel=ott&client=${CLIENT}`;
}

export async function fetchOttCatalogMobile(
  audience: OttAudience = 'student',
): Promise<OttCatalogItem[]> {
  const res = await apiFetch<{ success?: boolean; data?: OttCatalogItem[] }>(catalogPath(audience));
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
      subjectName: row.subjectName,
      productCode: row.productCode,
    }));
}

export async function fetchOttQuota(
  audience: OttAudience = 'student',
): Promise<OttQuotaStatus | null> {
  const res = await apiFetch<{ success?: boolean; data?: OttQuotaStatus }>(quotaPath(audience));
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

export async function fetchAdminOttDownloads(): Promise<OttDownloadRecord[]> {
  const res = await apiFetch<{ success?: boolean; data?: OttDownloadRecord[] }>(
    '/api/admin/ott/downloads',
  );
  const body = res.data as { data?: (OttDownloadRecord & { contentId?: string })[] };
  if (!res.ok || !Array.isArray(body?.data)) return [];
  return body.data.map((row) => ({
    ...row,
    contentId: String(row.contentId || row._id),
  }));
}

export async function fetchTeacherOttDownloads(): Promise<OttDownloadRecord[]> {
  const res = await apiFetch<{ success?: boolean; data?: OttDownloadRecord[] }>(
    '/api/teacher/ott/downloads',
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

export async function requestAdminOttDownload(contentId: string) {
  return apiFetch<{
    success?: boolean;
    data?: {
      alreadyDownloaded?: boolean;
      downloadUrl?: string;
      bytes?: number;
      title?: string;
    };
    message?: string;
    code?: string;
  }>('/api/admin/ott/downloads/request', {
    method: 'POST',
    body: JSON.stringify({ contentId }),
  });
}

export async function confirmAdminOttDownload(contentId: string, bytes: number) {
  return apiFetch<{ success?: boolean; data?: { quota?: OttQuotaStatus } }>(
    '/api/admin/ott/downloads/confirm',
    {
      method: 'POST',
      body: JSON.stringify({ contentId, bytes }),
    },
  );
}

export async function requestTeacherOttDownload(contentId: string) {
  return apiFetch<{
    success?: boolean;
    data?: {
      alreadyDownloaded?: boolean;
      downloadUrl?: string;
      bytes?: number;
      title?: string;
    };
    message?: string;
    code?: string;
  }>('/api/teacher/ott/downloads/request', {
    method: 'POST',
    body: JSON.stringify({ contentId }),
  });
}

export async function confirmTeacherOttDownload(contentId: string, bytes: number) {
  return apiFetch<{ success?: boolean; data?: { quota?: OttQuotaStatus } }>(
    '/api/teacher/ott/downloads/confirm',
    {
      method: 'POST',
      body: JSON.stringify({ contentId, bytes }),
    },
  );
}
