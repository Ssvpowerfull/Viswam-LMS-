import { loadFailed } from '@/src/lib/http-error';
import { saFetch } from './fetch';
import { createListCache } from './list-cache';

export type SchoolAdmin = {
  _id: string;
  schoolId?: string;
  name?: string;
  username?: string;
  email?: string;
  schoolName?: string;
  schoolCode?: string;
  state?: string;
  city?: string;
  district?: string;
  contactPerson?: string;
  phone?: string;
  secondaryContactPerson?: string;
  secondaryContactPhone?: string;
  pin?: string;
  isActive?: boolean;
  schoolDetails?: {
    city?: string;
    district?: string;
    state?: string;
    doorNo?: string;
    street?: string;
    area?: string;
    medium?: string;
    classesFrom?: string;
    classesTo?: string;
    totalStrength?: string;
    schoolType?: string;
  };
  status?: string;
  createdBySuperAdminUsername?: string;
  productCodes?: string[];
  primaryProductCode?: string;
  productAssignments?: {
    productCode?: string;
    classesFrom?: string;
    classesTo?: string;
    maxStrength?: number;
    classLicenses?: { classNumber: string; maxStrength: number; subjects?: string[] }[];
  }[];
};

const schoolAdminsCache = createListCache<SchoolAdmin>('super-admin:school-admins');

/** Cached school admins - for instant screen seeds; revalidate with fetchSchoolAdmins. */
export function peekSchoolAdminsCache(): SchoolAdmin[] | null {
  return schoolAdminsCache.peek();
}

export async function hydrateSchoolAdminsCache(): Promise<SchoolAdmin[] | null> {
  return schoolAdminsCache.hydrate();
}

export function clearSchoolAdminsCache(): void {
  schoolAdminsCache.clear();
}

export async function fetchSchoolAdmins(): Promise<SchoolAdmin[]> {
  const res = await saFetch<SchoolAdmin[]>('/api/super-admin/admins');
  if (!res.ok) throw loadFailed(res, 'schools');
  if (!Array.isArray(res.data)) return [];
  const rows = res.data.map((a) => ({
    ...a,
    _id: String(a._id || (a as { id?: string }).id || ''),
  }));
  if (rows.length) schoolAdminsCache.persist(rows);
  return rows;
}

/**
 * Lightweight school list for pickers (OMR / exams) — skips analytics aggregations.
 * Seeds from cache when available, then refreshes via ?lite=1.
 */
export async function fetchSchoolAdminsForPicker(): Promise<SchoolAdmin[]> {
  const res = await saFetch<SchoolAdmin[]>('/api/super-admin/admins?lite=1');
  if (!res.ok || !Array.isArray(res.data)) return [];
  return res.data.map((a) => ({
    ...a,
    _id: String(a._id || (a as { id?: string }).id || ''),
  }));
}

export async function createSchoolAdmin(payload: Record<string, unknown>): Promise<{
  ok: boolean;
  message?: string;
  duplicateField?: string;
  duplicateValue?: string;
  data?: { id?: string; _id?: string };
}> {
  const res = await saFetch<{ id?: string; _id?: string }>('/api/super-admin/admins', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return {
    ok: res.ok,
    message: res.message,
    duplicateField: res.duplicateField,
    duplicateValue: res.duplicateValue,
    data: res.data,
  };
}

export async function updateSchoolAdmin(
  id: string,
  payload: Record<string, unknown>,
): Promise<{
  ok: boolean;
  message?: string;
  duplicateField?: string;
  duplicateValue?: string;
  data?: { id?: string; _id?: string };
}> {
  const res = await saFetch<{ id?: string; _id?: string }>(`/api/super-admin/admins/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return {
    ok: res.ok,
    message: res.message,
    duplicateField: res.duplicateField,
    duplicateValue: res.duplicateValue,
    data: res.data,
  };
}

export async function deleteSchoolAdmin(id: string): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/admins/${id}`, { method: 'DELETE' });
  return { ok: res.ok, message: res.message };
}

export async function resetSchoolAdminPassword(
  id: string,
  password: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`/api/super-admin/admins/${id}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  return { ok: res.ok, message: res.message };
}

export async function fetchSchoolDetail(adminId: string): Promise<Record<string, unknown> | null> {
  const res = await saFetch<Record<string, unknown>>(
    `/api/super-admin/admins/${adminId}/school-detail`,
  );
  return res.ok ? (res.data as Record<string, unknown>) : null;
}
