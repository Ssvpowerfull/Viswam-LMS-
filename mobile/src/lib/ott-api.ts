import { apiFetch, unwrapApiData, withCacheBust } from '@/src/lib/api';
import { compareCatalogOrder, sortByCatalogOrder } from '@/src/lib/catalog-order';
import { getOttContentDownloadProxyUrl, resolveMediaUrl } from '@/src/lib/media-url';
import { dedupePlaybackUris, prioritizePlaybackUris, selectStreamPlaybackUris } from '@/src/lib/ott-stream-playback';
import { inferSubjectFromVideoTitle } from '@/src/lib/subject-names';
import { fetchTeacherLearningPaths } from '@/src/lib/teacher-api';

import { ottProgressOutbox, ottProgressOwner } from './ott/progress-sync';

const CLIENT = 'mobile';

export type OttAudience = 'student' | 'admin' | 'teacher';

export type OttDeliveryMode = 'download' | 'stream' | 'hybrid';

export type OttCatalogItem = {
  _id: string;
  title?: string;
  chapter?: string;
  fileUrl?: string;
  downloadUrl?: string;
  streamVideoId?: string;
  thumbnailUrl?: string;
  /** Public URL of a .vtt/.srt sidecar, when the studio attached one. */
  subtitleUrl?: string | null;
  subtitleLanguage?: string | null;
  duration?: number;
  size?: number;
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
  catalogOrder?: number;
  createdAt?: string;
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
  /** Block screenshots and recording in OTT (school policy). */
  screenProtectionEnabled?: boolean;
  allowCastingEnabled?: boolean;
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
  /** Best public HTTPS URL for Chromecast (from server when available). */
  castUrl?: string | null;
  /** The video's thumbnail (Bunny), shown on the TV while it loads or is paused. */
  thumbnailUrl?: string | null;
  streamVideoId?: string;
  /** Sidecar subtitles (.vtt/.srt) rendered as an overlay by the player. */
  subtitleUrl?: string | null;
  subtitleLanguage?: string | null;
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
    chapter: String(row.chapter || '').trim() || undefined,
    fileUrl: row.fileUrl,
    downloadUrl: row.downloadUrl,
    streamVideoId: row.streamVideoId,
    thumbnailUrl: row.thumbnailUrl,
    subtitleUrl: row.subtitleUrl ? resolveMediaUrl(String(row.subtitleUrl)) : null,
    subtitleLanguage: row.subtitleLanguage || null,
    duration: row.duration,
    size: row.size,
    classNumber,
    subjectName: subjectName || undefined,
    productCode: row.productCode || subjectObj?.productCode,
    catalogOrder:
      typeof row.catalogOrder === 'number' && row.catalogOrder > 0 ? row.catalogOrder : undefined,
    createdAt: row.createdAt ? String(row.createdAt) : undefined,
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

export function normalizeOttQuota(raw: OttQuotaStatus | null): OttQuotaStatus | null {
  if (!raw) return null;
  const delivery = raw.delivery || {};
  return {
    ...raw,
    ottMode: (raw.ottMode || delivery.mode) as OttDeliveryMode | undefined,
    streamingEnabled: raw.streamingEnabled ?? delivery.streamingEnabled,
    downloadsEnabled: raw.downloadsEnabled ?? delivery.downloadsEnabled,
    maxVideoViews: raw.maxVideoViews ?? delivery.maxVideoViews ?? null,
  };
}

export const VIEW_LIMIT_USER_MESSAGE =
  'View limit reached. Download this video to watch offline, or contact your administrator.';

export function isViewLimitReached(code?: string | null, message?: string | null): boolean {
  const c = String(code || '').toUpperCase();
  if (c === 'VIEW_LIMIT_REACHED' || c === 'VIEW_LIMIT') return true;
  return /view limit reached/i.test(String(message || ''));
}

/** True when streaming views for a video are exhausted under the current school cap. */
export function isOttStreamLimitReached(
  item: Pick<OttCatalogItem, 'viewsUsed' | 'maxViews' | 'viewsRemaining'>,
): boolean {
  if (item.viewsRemaining === 0) return true;
  if (item.maxViews != null && Number(item.viewsUsed) >= item.maxViews) return true;
  return false;
}

export function formatOttStreamUsage(
  viewsUsed: number | null | undefined,
  maxViews: number | null | undefined,
): string {
  const used = Number(viewsUsed) || 0;
  if (maxViews == null) return `${used} view${used === 1 ? '' : 's'}`;
  const suffix = used >= maxViews ? ' · Limit reached' : '';
  return `${used} / ${maxViews} views${suffix}`;
}

export function resolveOttMode(quota: OttQuotaStatus | null): OttDeliveryMode {
  const normalized = normalizeOttQuota(quota);
  const explicit = normalized?.ottMode;
  if (explicit === 'download' || explicit === 'stream' || explicit === 'hybrid') {
    return explicit;
  }

  const streamOn = normalized?.streamingEnabled !== false;
  const downloadOn = normalized?.downloadsEnabled !== false;
  if (streamOn && !downloadOn) return 'stream';
  if (downloadOn && !streamOn) return 'download';
  if (streamOn && downloadOn) return 'hybrid';
  return 'download';
}

/** Whether the school plan allows streaming on this device. */
export function ottShowStream(quota: OttQuotaStatus | null): boolean {
  const mode = resolveOttMode(quota);
  if (mode === 'download') return false;
  return normalizeOttQuota(quota)?.streamingEnabled !== false;
}

/** Whether the school plan allows downloads on this device. */
export function ottShowDownload(quota: OttQuotaStatus | null): boolean {
  const mode = resolveOttMode(quota);
  if (mode === 'stream') return false;
  return normalizeOttQuota(quota)?.downloadsEnabled !== false;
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

/**
 * S-02: fresh signed links for a view that already started (Cast retry/reconnect after the 4-hour link
 * expiry). The server neither checks nor counts a view here; it refuses when no view started recently.
 */
export async function refreshOttStream(
  contentId: string,
  audience: OttAudience,
): Promise<{ ok: true; payload: OttStreamPayload } | { ok: false; message: string; code?: string }> {
  const res = await apiFetch<{ data?: OttStreamPayload; message?: string; code?: string }>(
    streamRequestPath(audience).replace(/\/request$/, '/refresh'),
    { method: 'POST', body: JSON.stringify({ contentId }) },
  );
  const payload = res.data?.data;
  if (!res.ok || !payload) {
    return {
      ok: false,
      code: res.data?.code,
      message: String(res.data?.message || res.message || 'Could not refresh the video link.'),
    };
  }
  return { ok: true, payload };
}

/** Normalize stream API payload + catalog row into player-ready session. */
export async function resolveOttStreamSession(
  contentId: string,
  audience: OttAudience,
  item: Pick<OttCatalogItem, 'title' | 'fileUrl' | 'downloadUrl' | 'subtitleUrl' | 'subtitleLanguage'>,
  payload: OttStreamPayload,
): Promise<OttStreamPayload> {
  const title = payload.title || item.title || 'Video';
  const subtitleRaw = payload.subtitleUrl || item.subtitleUrl || null;
  const subtitleUrl = subtitleRaw ? resolveMediaUrl(String(subtitleRaw)) : null;
  const raw = item.downloadUrl || item.fileUrl || payload.fileUrl || payload.downloadUrl;
  const proxyPlaybackUrl = raw
    ? await getOttContentDownloadProxyUrl(resolveMediaUrl(String(raw)), title)
    : null;

  const nativePlaybackUris = selectStreamPlaybackUris([
    ...(payload.mp4Urls || []),
    payload.mp4Url,
    payload.hlsUrl,
    payload.nativePlaybackUrl,
    payload.downloadUrl,
    proxyPlaybackUrl,
    item.downloadUrl ? resolveMediaUrl(item.downloadUrl) : null,
    item.fileUrl ? resolveMediaUrl(item.fileUrl) : null,
  ]);

  const castUrl =
    payload.castUrl && !String(payload.castUrl).includes('iframe.mediadelivery.net')
      ? resolveMediaUrl(String(payload.castUrl))
      : null;

  return {
    ...payload,
    contentId,
    title,
    playbackUrl: payload.playbackUrl || nativePlaybackUris[0] || '',
    hlsUrl: payload.hlsUrl,
    nativePlaybackUrl: nativePlaybackUris[0] || null,
    playbackUris: nativePlaybackUris,
    castUrl,
    subtitleUrl,
    subtitleLanguage: payload.subtitleLanguage || item.subtitleLanguage || null,
  };
}

export async function startOttStreamSession(
  contentId: string,
  audience: OttAudience,
  item: Pick<OttCatalogItem, 'title' | 'fileUrl' | 'downloadUrl' | 'subtitleUrl' | 'subtitleLanguage'>,
): Promise<{ ok: true; session: OttStreamPayload } | { ok: false; message: string; code?: string }> {
  const res = await requestOttStream(contentId, audience);
  const body = res.data as {
    success?: boolean;
    data?: OttStreamPayload;
    message?: string;
    code?: string;
    error?: string;
  };
  const payload = body?.data;
  if (!res.ok || !payload?.playbackUrl) {
    const failCode = String(body?.code || body?.error || '');
    const failMessage = String(body?.message || res.message || '').trim();
    if (isViewLimitReached(failCode, failMessage)) {
      return {
        ok: false,
        code: 'VIEW_LIMIT_REACHED',
        message: failMessage || VIEW_LIMIT_USER_MESSAGE,
      };
    }
    const noFallback = new Set([
      'STREAMING_DISABLED',
      'WEB_STREAMING_DISABLED',
      'SCHOOL_SUSPENDED',
    ]);
    if (noFallback.has(failCode)) {
      return {
        ok: false,
        code: failCode,
        message: failMessage || 'Streaming is unavailable. Contact your administrator.',
      };
    }
    const fallbackUris = dedupePlaybackUris([
      item.downloadUrl ? resolveMediaUrl(item.downloadUrl) : null,
      item.fileUrl ? resolveMediaUrl(item.fileUrl) : null,
    ]);
    if (
      fallbackUris.length > 0 &&
      (failCode === 'STREAM_NOT_CONFIGURED' || failCode === 'STREAM_PROVIDER_UNAVAILABLE')
    ) {
      const proxy = item.downloadUrl || item.fileUrl
        ? await getOttContentDownloadProxyUrl(
            resolveMediaUrl(String(item.downloadUrl || item.fileUrl)),
            item.title || 'Video',
          )
        : fallbackUris[0];
      const uris = prioritizePlaybackUris(dedupePlaybackUris([proxy, ...fallbackUris]));
      return {
        ok: true,
        session: {
          contentId,
          title: item.title || 'Video',
          playbackUrl: uris[0] || fallbackUris[0],
          hlsUrl: uris.find((u) => u.toLowerCase().includes('.m3u8')) || null,
          nativePlaybackUrl: uris[0] || null,
          playbackUris: uris,
          subtitleUrl: item.subtitleUrl ? resolveMediaUrl(String(item.subtitleUrl)) : null,
          subtitleLanguage: item.subtitleLanguage || null,
        },
      };
    }
    return {
      ok: false,
      message: failMessage || 'Streaming is unavailable. Contact your administrator.',
      code: failCode || undefined,
    };
  }

  const session = await resolveOttStreamSession(contentId, audience, item, payload);
  return { ok: true, session };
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
        chapter: String((r as { chapter?: string }).chapter || '').trim() || undefined,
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
        catalogOrder: Number((r as { catalogOrder?: number }).catalogOrder) || 0,
        createdAt: String((r as { createdAt?: string }).createdAt || ''),
        size: Number(r.size) || 0,
        duration: Number(r.duration) || 0,
        thumbnailUrl: String(r.thumbnailUrl || ''),
      };
      if (isDownloadableOttRow(item)) items.push(mapOttCatalogRow(item as OttCatalogItem & { _id: string }));
    }
  }
  return sortByCatalogOrder(items);
}

export type OttCatalogFetchResult = {
  items: OttCatalogItem[];
  error?: string;
};

const OTT_CATALOG_TTL_MS = 90_000;
const ottCatalogMem = new Map<string, { at: number; data: OttCatalogFetchResult }>();
const ottCatalogInflight = new Map<string, Promise<OttCatalogFetchResult>>();

export function invalidateOttCatalogCache(audience?: OttAudience): void {
  if (audience) {
    ottCatalogMem.delete(audience);
    ottCatalogInflight.delete(audience);
    return;
  }
  ottCatalogMem.clear();
  ottCatalogInflight.clear();
}

export async function fetchRecentOttVideos(
  audience: OttAudience = 'teacher',
  limit = 12,
): Promise<OttCatalogItem[]> {
  const { items } = await fetchOttCatalogMobile(audience);
  return [...items]
    .sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      if (tb !== ta) return tb - ta;
      return compareCatalogOrder(a, b);
    })
    .slice(0, limit);
}

async function loadOttCatalogMobile(
  audience: OttAudience,
): Promise<OttCatalogFetchResult> {
  const path = catalogPath(audience);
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

  return { items: sortByCatalogOrder(items) };
}

export async function fetchOttCatalogMobile(
  audience: OttAudience = 'student',
  opts?: { bustCache?: boolean },
): Promise<OttCatalogFetchResult> {
  if (opts?.bustCache) {
    invalidateOttCatalogCache(audience);
    const data = await loadOttCatalogMobile(audience);
    ottCatalogMem.set(audience, { at: Date.now(), data });
    return data;
  }

  const hit = ottCatalogMem.get(audience);
  if (hit && Date.now() - hit.at < OTT_CATALOG_TTL_MS) {
    return hit.data;
  }

  const pending = ottCatalogInflight.get(audience);
  if (pending) return pending;

  const request = (async () => {
    try {
      const data = await loadOttCatalogMobile(audience);
      ottCatalogMem.set(audience, { at: Date.now(), data });
      return data;
    } finally {
      ottCatalogInflight.delete(audience);
    }
  })();

  ottCatalogInflight.set(audience, request);
  return request;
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

export async function authorizeOttCast(
  audience: OttAudience = 'student',
  contentId?: string | null,
): Promise<{ ok: boolean; message?: string; code?: string }> {
  const path =
    audience === 'admin'
      ? '/api/admin/ott/cast/authorize'
      : audience === 'teacher'
        ? '/api/teacher/ott/cast/authorize'
        : '/api/student/ott/cast/authorize';
  const res = await apiFetch<{ success?: boolean; data?: { allowCastingEnabled?: boolean }; message?: string; code?: string }>(
    path,
    { method: 'POST', body: JSON.stringify({ contentId: contentId || undefined }) },
  );
  const body = res.data as { data?: { allowCastingEnabled?: boolean }; message?: string; code?: string };
  if (!res.ok || body?.data?.allowCastingEnabled !== true) {
    return {
      ok: false,
      message: body?.message || 'Casting is not enabled for your school.',
      code: body?.code || 'CASTING_DISABLED',
    };
  }
  return { ok: true };
}

export async function fetchOttQuota(
  audience: OttAudience = 'student',
): Promise<OttQuotaStatus | null> {
  const res = await apiFetch<{ success?: boolean; data?: OttQuotaStatus }>(
    withCacheBust(quotaPath(audience)),
  );
  const body = res.data as { data?: OttQuotaStatus };
  return res.ok && body?.data ? normalizeOttQuota(body.data) : null;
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

/** Resolve a human video title from download API payloads (student/teacher nest under content). */
export function resolveOttDownloadTitle(
  payload:
    | {
        title?: string;
        content?: { title?: string } | null;
        download?: { title?: string } | null;
      }
    | null
    | undefined,
  fallbackTitle?: string,
): string {
  const candidates = [
    payload?.title,
    payload?.content?.title,
    payload?.download?.title,
    fallbackTitle,
  ];
  for (const raw of candidates) {
    const t = String(raw || '').trim();
    if (!t) continue;
    // Never persist Mongo ids / opaque hashes as the display title.
    if (/^[a-f0-9]{20,}$/i.test(t)) continue;
    if (/^[a-f0-9]{12,}\.\.\.[a-f0-9]{2,}$/i.test(t)) continue;
    return t;
  }
  return 'Video';
}

export async function requestOttDownload(contentId: string) {
  return apiFetch<{
    success?: boolean;
    data?: {
      alreadyDownloaded?: boolean;
      downloadUrl?: string;
      bytes?: number;
      title?: string;
      content?: OttCatalogItem;
      download?: { title?: string };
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
      content?: OttCatalogItem;
      download?: { title?: string };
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

export type OttWatchProgressEntry = {
  videoId: string;
  positionSeconds: number;
  durationSeconds: number;
  updatedAt?: string;
  completed?: boolean;
  progressPercent?: number;
  watchTimeSeconds?: number;
  title?: string;
};

export type OttProgressAudience = OttAudience | 'super-admin';

function ottProgressPath(audience: OttProgressAudience): string | null {
  if (audience === 'admin') return '/api/admin/ott/progress';
  if (audience === 'teacher') return '/api/teacher/ott/progress';
  if (audience === 'student') return '/api/student/ott/progress';
  if (audience === 'super-admin') return '/api/super-admin/ott/progress';
  return null;
}

function ottContinuePath(audience: OttProgressAudience): string | null {
  if (audience === 'admin') return '/api/admin/ott/continue-watching';
  if (audience === 'teacher') return '/api/teacher/ott/continue-watching';
  if (audience === 'student') return '/api/student/ott/continue-watching';
  if (audience === 'super-admin') return '/api/super-admin/ott/continue-watching';
  return null;
}

export async function fetchOttProgressMap(
  audience: OttProgressAudience,
): Promise<Record<string, OttWatchProgressEntry>> {
  const path = ottProgressPath(audience);
  if (!path) return {};
  const res = await apiFetch<{ success?: boolean; data?: Record<string, OttWatchProgressEntry> }>(path);
  if (!res.ok) return {};
  const body = res.data as { data?: Record<string, OttWatchProgressEntry> };
  return body?.data || {};
}

export async function fetchContinueWatchingIds(audience: OttProgressAudience): Promise<string[]> {
  const path = ottContinuePath(audience);
  if (!path) return [];
  const res = await apiFetch<{ success?: boolean; data?: string[] }>(path);
  if (!res.ok) return [];
  const body = res.data as { data?: string[] };
  return (body?.data || []).map(String);
}

export async function postOttWatchProgress(
  audience: OttProgressAudience,
  payload: {
    watchSessionId?: string;
    sessionWatchSeconds?: number;
    watchedAt?: string;
    contentId: string;
    positionSeconds: number;
    durationSeconds: number;
    watchTimeDelta?: number;
    playbackMode?: 'stream' | 'download';
    title?: string;
    subjectId?: string;
    clientPlatform?: 'mobile' | 'desktop' | 'web';
  },
  capturedOwner?: string | null,
): Promise<void> {
  const path = ottProgressPath(audience);
  if (!path) return;
  const body = { ...payload, clientPlatform: 'mobile' as const };
  const owner = capturedOwner === undefined ? await ottProgressOwner() : capturedOwner;
  if (owner && body.watchSessionId && body.sessionWatchSeconds !== undefined && body.watchedAt) {
    try {
      await ottProgressOutbox.enqueue({ owner, audience, payload: { ...body, watchSessionId: body.watchSessionId, watchedAt: body.watchedAt, sessionWatchSeconds: body.sessionWatchSeconds } });
      return;
    } catch (error) {
      // AsyncStorage unavailable: still deliver this heartbeat directly.
      console.warn('OTT watch outbox unavailable; sending directly:', error);
    }
  }
  await apiFetch(path, {
    method: 'POST',
    body: JSON.stringify(body),
  });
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
