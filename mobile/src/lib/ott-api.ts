import { apiFetch, unwrapApiData } from '@/src/lib/api';
import { fetchTeacherLearningPaths } from '@/src/lib/teacher-api';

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
  return `/api/student/vishwam-edu-content?type=Video&channel=ott&client=${CLIENT}`;
}

function isDownloadableOttRow(row: { fileUrl?: string }): boolean {
  const url = String(row.fileUrl || '').toLowerCase();
  if (!url) return true;
  return !url.includes('youtube.com') && !url.includes('youtu.be');
}

function mapOttCatalogRow(row: OttCatalogItem & { _id: string }): OttCatalogItem {
  return {
    _id: String(row._id),
    title: row.title,
    fileUrl: row.fileUrl,
    thumbnailUrl: row.thumbnailUrl,
    duration: row.duration,
    size: row.size,
    classNumber: row.classNumber,
    subjectName: row.subjectName,
    productCode: row.productCode,
  };
}

async function fetchTeacherOttCatalogFromLearningPaths(): Promise<OttCatalogItem[]> {
  const subjects = await fetchTeacherLearningPaths();
  const items: OttCatalogItem[] = [];
  const seen = new Set<string>();
  for (const subject of subjects) {
    for (const row of subject.vishwamEduContent || []) {
      if (String((row as { contentChannel?: string }).contentChannel || '').toLowerCase() !== 'ott') {
        continue;
      }
      const id = String(row._id || '');
      if (!id || seen.has(id)) continue;
      seen.add(id);
      const item: OttCatalogItem = {
        _id: id,
        title: row.title,
        fileUrl:
          row.fileUrl ||
          (Array.isArray((row as { fileUrls?: string[] }).fileUrls)
            ? (row as { fileUrls?: string[] }).fileUrls?.find((u) => String(u || '').trim())
            : undefined),
        classNumber: subject.classNumber,
        subjectName: subject.name,
        productCode: subject.productCode,
        size: Number((row as { size?: number }).size) || 0,
        duration: Number((row as { duration?: number }).duration) || 0,
        thumbnailUrl: String((row as { thumbnailUrl?: string }).thumbnailUrl || ''),
      };
      if (isDownloadableOttRow(item)) items.push(mapOttCatalogRow(item as OttCatalogItem & { _id: string }));
    }
  }
  return items.sort((a, b) => String(a.title || '').localeCompare(String(b.title || '')));
}

export type OttCatalogFetchResult = {
  items: OttCatalogItem[];
  error?: string;
};

export async function fetchOttCatalogMobile(
  audience: OttAudience = 'student',
): Promise<OttCatalogFetchResult> {
  const res = await apiFetch(catalogPath(audience));
  if (!res.ok) {
    if (audience === 'teacher') {
      const fallback = await fetchTeacherOttCatalogFromLearningPaths();
      if (fallback.length) return { items: fallback };
    }
    return {
      items: [],
      error: res.message || `Could not load OTT catalog (HTTP ${res.status || 'network'})`,
    };
  }

  const rows = unwrapApiData<OttCatalogItem[]>(res.data);
  if (!Array.isArray(rows)) {
    if (audience === 'teacher') {
      const fallback = await fetchTeacherOttCatalogFromLearningPaths();
      if (fallback.length) return { items: fallback };
    }
    return { items: [], error: 'OTT catalog response was invalid' };
  }

  let items = rows.filter(isDownloadableOttRow).map((row) => mapOttCatalogRow(row as OttCatalogItem & { _id: string }));

  if (!items.length && audience === 'teacher') {
    const fallback = await fetchTeacherOttCatalogFromLearningPaths();
    if (fallback.length) items = fallback;
  }

  return { items };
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
