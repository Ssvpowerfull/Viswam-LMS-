import { apiFetch, unwrapApiData, withCacheBust } from '@/src/lib/api';
import { inferSubjectFromVideoTitle } from '@/src/lib/subject-names';
import { fetchTeacherLearningPaths } from '@/src/lib/teacher-api';

const CLIENT = 'mobile';

export type OttAudience = 'student' | 'admin' | 'teacher';

export type OttDeliveryMode = 'download' | 'stream' | 'hybrid';

export type OttCatalogItem = {
  _id: string;
  title?: string;
  fileUrl?: string;
  downloadUrl?: string;
  streamVideoId?: string;
  thumbnailUrl?: string;
  duration?: number;
  size?: number;
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
  viewsUsed?: number;
  maxViews?: number | null;
  viewsRemaining?: number | null;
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
  streamingEnabled?: boolean;
  /** Block screenshots, recording, and screen cast in OTT (school policy). */
  screenProtectionEnabled?: boolean;
  ottMode?: OttDeliveryMode;
  maxVideoViews?: number | null;
  delivery?: {
    mode?: OttDeliveryMode;
    streamingEnabled?: boolean;
    downloadsEnabled?: boolean;
    maxVideoViews?: number | null;
  };
  teacherBytesUsed?: number;
  adminBytesUsed?: number;
};

export type OttStreamPayload = {
  contentId: string;
  title: string;
  playbackUrl: string;
  hlsUrl?: string | null;
  mp4Url?: string | null;
  mp4Urls?: string[] | null;
  downloadUrl?: string | null;
  fileUrl?: string | null;
  nativePlaybackUrl?: string | null;
  playbackUris?: string[];
  streamVideoId?: string;
  viewsUsed?: number;
  maxViews?: number | null;
  viewsRemaining?: number | null;
};

export type OttStreamConfirmResult = {
  contentId: string;
  totalViews: number;
  maxViews: number | null;
  viewsRemaining: number | null;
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

function mapOttCatalogRow(
  row: OttCatalogItem & {
    _id: string;
    subject?: { name?: string; classNumber?: string; productCode?: string } | string;
  },
): OttCatalogItem {
  const subjectObj =
    row.subject && typeof row.subject === 'object' ? row.subject : undefined;
  const classNumber =
    row.classNumber != null && String(row.classNumber).trim()
      ? String(row.classNumber)
      : subjectObj?.classNumber != null
        ? String(subjectObj.classNumber)
        : undefined;
  const subjectName =
    String(row.subjectName || '').trim() ||
    String(subjectObj?.name || '').trim() ||
    inferSubjectFromVideoTitle(row.title || '');

  return {
    _id: String(row._id),
    title: row.title,
    fileUrl: row.fileUrl,
    downloadUrl: row.downloadUrl,
    streamVideoId: row.streamVideoId,
    thumbnailUrl: row.thumbnailUrl,
    duration: row.duration,
    size: row.size,
    classNumber,
    subjectName: subjectName || undefined,
    productCode: row.productCode || subjectObj?.productCode,
    viewsUsed: row.viewsUsed,
    maxViews: row.maxViews,
    viewsRemaining: row.viewsRemaining,
  };
}

function streamRequestPath(audience: OttAudience): string {
  if (audience === 'admin') return '/api/admin/ott/stream/request';
  if (audience === 'teacher') return '/api/teacher/ott/stream/request';
  return '/api/student/ott/stream/request';
}

function streamStartPath(audience: OttAudience): string {
  if (audience === 'admin') return '/api/admin/ott/stream/start';
  if (audience === 'teacher') return '/api/teacher/ott/stream/start';
  return '/api/student/ott/stream/start';
}

export function resolveOttMode(quota: OttQuotaStatus | null): OttDeliveryMode {
  return (
    quota?.ottMode ||
    quota?.delivery?.mode ||
    (quota?.streamingEnabled && !quota?.downloadsEnabled
      ? 'stream'
      : quota?.downloadsEnabled && !quota?.streamingEnabled
        ? 'download'
        : 'hybrid')
  );
}

export async function requestOttStream(contentId: string, audience: OttAudience = 'student') {
  return apiFetch<{
    success?: boolean;
    data?: OttStreamPayload;
    message?: string;
    code?: string;
    error?: string;
  }>(streamRequestPath(audience), {
    method: 'POST',
    body: JSON.stringify({ contentId }),
  });
}

export async function confirmOttStreamStart(contentId: string, audience: OttAudience = 'student') {
  const res = await apiFetch<{ data?: OttStreamConfirmResult }>(streamStartPath(audience), {
    method: 'POST',
    body: JSON.stringify({ contentId }),
  });
  if (!res.ok) return null;
  return res.data?.data ?? null;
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
      const r = row as OttCatalogItem & { fileUrls?: string[]; contentChannel?: string };
      const item: OttCatalogItem = {
        _id: id,
        title: r.title,
        fileUrl:
          r.fileUrl ||
          (Array.isArray(r.fileUrls)
            ? r.fileUrls.find((u) => String(u || '').trim())
            : undefined),
        downloadUrl: r.downloadUrl,
        streamVideoId: r.streamVideoId,
        classNumber: subject.classNumber,
        subjectName: subject.name,
        productCode: subject.productCode,
        size: Number(r.size) || 0,
        duration: Number(r.duration) || 0,
        thumbnailUrl: String(r.thumbnailUrl || ''),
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
  opts?: { bustCache?: boolean },
): Promise<OttCatalogFetchResult> {
  const path = opts?.bustCache ? withCacheBust(catalogPath(audience)) : catalogPath(audience);
  const res = await apiFetch(path);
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

export type OttUsageDownloadItem = {
  contentId: string;
  title: string;
  bytes: number;
  monthKey: string;
  downloadedAt: string | null;
};

export type OttUsageStreamItem = {
  contentId: string;
  title: string;
  viewsUsed: number;
  maxViews: number | null;
  viewsRemaining: number | null;
  lastViewedAt: string | null;
};

export type OttUsageReport = {
  downloads: {
    monthKey: string;
    monthBytes: number;
    allTimeBytes: number;
    count: number;
    monthCount: number;
    items: OttUsageDownloadItem[];
  };
  streams: {
    maxViewsPerVideo: number | null;
    totalViews: number;
    count: number;
    items: OttUsageStreamItem[];
  };
};

function usagePath(audience: OttAudience): string {
  if (audience === 'admin') return '/api/admin/ott/usage';
  if (audience === 'teacher') return '/api/teacher/ott/usage';
  return '/api/student/ott/usage';
}

export async function fetchOttUsage(
  audience: OttAudience = 'student',
): Promise<OttUsageReport | null> {
  const res = await apiFetch<{ success?: boolean; data?: OttUsageReport }>(
    withCacheBust(usagePath(audience)),
  );
  const body = res.data as { data?: OttUsageReport };
  return res.ok && body?.data ? body.data : null;
}

export async function fetchOttQuota(
  audience: OttAudience = 'student',
): Promise<OttQuotaStatus | null> {
  const res = await apiFetch<{ success?: boolean; data?: OttQuotaStatus }>(
    withCacheBust(quotaPath(audience)),
  );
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

export type OttQuotaResetRequest = {
  _id: string;
  schoolId: string;
  schoolName: string;
  monthKey: string;
  status: 'pending' | 'approved' | 'rejected';
  message?: string;
  requestedByRole: 'admin' | 'teacher';
  createdAt?: string;
};

function quotaResetRequestPath(audience: OttAudience): string | null {
  if (audience === 'admin') return '/api/admin/ott/quota-reset-request';
  if (audience === 'teacher') return '/api/teacher/ott/quota-reset-request';
  return null;
}

export async function fetchOttQuotaResetRequest(
  audience: OttAudience,
): Promise<OttQuotaResetRequest | null> {
  const path = quotaResetRequestPath(audience);
  if (!path) return null;
  const res = await apiFetch<{ success?: boolean; data?: OttQuotaResetRequest | null }>(
    withCacheBust(path),
  );
  const body = res.data as { data?: OttQuotaResetRequest | null };
  return res.ok ? body?.data || null : null;
}

export async function submitOttQuotaResetRequest(
  audience: OttAudience,
  message?: string,
): Promise<{ ok: boolean; message?: string; data?: OttQuotaResetRequest | null }> {
  const path = quotaResetRequestPath(audience);
  if (!path) return { ok: false, message: 'Not available for this role' };
  const res = await apiFetch<{ success?: boolean; message?: string; data?: OttQuotaResetRequest }>(
    path,
    {
      method: 'POST',
      body: JSON.stringify({ message: message || '' }),
    },
  );
  const body = res.data as { message?: string; data?: OttQuotaResetRequest };
  if (!res.ok) return { ok: false, message: body?.message || res.message || 'Request failed' };
  return { ok: true, message: body?.message, data: body?.data || null };
}
