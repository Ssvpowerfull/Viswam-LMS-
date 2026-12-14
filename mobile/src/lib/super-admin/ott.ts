import { loadFailed } from '@/src/lib/http-error';
import {
  ensureRestrictionsShape,
  type OttRestrictionsPayload,
  type VideoForAccess,
} from '@/src/lib/ott-restrictions';
import { saFetch } from './fetch';

export type OttSchoolRow = {
  _id: string;
  schoolName?: string;
  name?: string;
  email?: string;
};

export type OttVideoRow = {
  _id: string;
  title?: string;
  classNumber?: string;
  productCode?: string;
  subject?: string | { name?: string };
};

export async function fetchOttSchools(): Promise<OttSchoolRow[]> {
  const res = await saFetch<OttSchoolRow[]>('/api/super-admin/ott/schools');
  if (!res.ok) throw loadFailed(res, 'schools');
  return Array.isArray(res.data) ? res.data : [];
}

export function mapOttRowsToAccessVideos(rows: OttVideoRow[]): VideoForAccess[] {
  return rows.map((v) => ({
    _id: v._id,
    title: v.title || 'Untitled',
    classNumber: v.classNumber,
    subject:
      typeof v.subject === 'object' && v.subject?.name
        ? { name: v.subject.name }
        : typeof v.subject === 'string'
          ? { name: v.subject }
          : undefined,
  }));
}

export async function fetchSchoolOttAccessVideos(
  schoolId: string,
): Promise<{ videos: VideoForAccess[]; message?: string }> {
  const res = await saFetch<OttVideoRow[]>(`/api/super-admin/ott/schools/${schoolId}/access-videos`);
  if (!res.ok) {
    return { videos: [], message: res.message || 'Failed to load school OTT videos' };
  }
  return {
    videos: mapOttRowsToAccessVideos(Array.isArray(res.data) ? res.data : []),
    message: res.message,
  };
}

export async function fetchSchoolOttRestrictions(
  schoolId: string,
): Promise<OttRestrictionsPayload | null> {
  const res = await saFetch<OttRestrictionsPayload>(
    `/api/super-admin/ott/schools/${schoolId}/restrictions`,
  );
  if (!res.ok) return null;
  return ensureRestrictionsShape(res.data);
}

export async function saveSchoolOttRestrictions(
  schoolId: string,
  payload: OttRestrictionsPayload,
): Promise<{ ok: boolean; data?: OttRestrictionsPayload; message?: string }> {
  const res = await saFetch<OttRestrictionsPayload>(
    `/api/super-admin/ott/schools/${schoolId}/restrictions`,
    { method: 'PUT', body: JSON.stringify(payload) },
  );
  return {
    ok: res.ok,
    data: res.data ? ensureRestrictionsShape(res.data) ?? undefined : undefined,
    message: res.message,
  };
}

export type SchoolOttQuota = {
  monthKey: string;
  schoolMonthlyDownloadGB: number;
  schoolBytesUsed: number;
  /** Sent by the backend (ottDownloadService / ottService). */
  schoolAggregateBytesUsed?: number;
  schoolBytesRemaining: number;
  schoolBytesCap?: number;
  downloadsEnabled: boolean;
  canDownloadMore: boolean;
};

export async function fetchSchoolOttQuota(schoolId: string): Promise<SchoolOttQuota | null> {
  const res = await saFetch<SchoolOttQuota>(`/api/super-admin/ott/schools/${schoolId}/quota`);
  return res.ok && res.data ? res.data : null;
}

export async function resetSchoolOttQuota(schoolId: string): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch<{ message?: string }>(
    `/api/super-admin/ott/schools/${schoolId}/quota/reset`,
    { method: 'POST', body: JSON.stringify({}) },
  );
  const body = res.data as { message?: string };
  return { ok: res.ok, message: body?.message || res.message };
}
