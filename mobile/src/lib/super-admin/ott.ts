import { ensureRestrictionsShape, type OttRestrictionsPayload } from '@/src/lib/ott-restrictions';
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
  return res.ok && Array.isArray(res.data) ? res.data : [];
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
