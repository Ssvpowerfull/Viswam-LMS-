import { API_BASE_URL } from '@/lib/api-config';
import { HttpError } from '@/lib/http-error';
import type { Product, SchoolProductAssignment } from '@/lib/products';

function authHeaders(): Record<string, string> {
  const token = localStorage.getItem('authToken');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

async function swFetch<T>(path: string, options: RequestInit = {}) {
  const url = path.startsWith('http')
    ? path
    : `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`;
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const res = await fetch(url, {
    ...options,
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...authHeaders(),
      ...(options.headers as Record<string, string>),
    },
  });
  const json = await res.json().catch(() => ({}));
  const payload = json as { data?: T; message?: string; success?: boolean };
  return {
    ok: res.ok && payload.success !== false,
    status: res.status,
    data: (payload.data ?? json) as T,
    message: payload.message || (json as { message?: string }).message,
  };
}

export type SchoolWorkspaceProfile = {
  schoolName?: string;
  name?: string;
  username?: string;
  email?: string;
  board?: string;
  status?: string;
  schoolCode?: string;
};

export type SchoolWorkspaceDetail = {
  profile: SchoolWorkspaceProfile | null;
  /** null when the detail request failed: show "—", never a fake 0 (HUI-010). */
  stats: { students: number; teachers: number } | null;
  productAssignments?: SchoolProductAssignment[];
};

export type SchoolTeacher = {
  id: string;
  _id?: string;
  fullName: string;
  username?: string;
  email: string;
  phone?: string;
  department?: string;
  qualifications?: string;
  isActive?: boolean;
  assignedClassIds?: string[];
  productAssignments?: {
    productCode: string;
    classLicenses?: { classNumber: string; subjects?: string[] }[];
  }[];
};

export type SchoolClassRow = {
  id: string;
  name?: string;
  classNumber?: string;
  section?: string;
  productCode?: string;
  studentCount?: number;
  subject?: string;
};

export type SchoolStudent = {
  studentProductAssignments?: { productCode: string; classLicenses: { classNumber: string; subjects: string[] }[] }[];
  licensedProductCode?: string;
  id: string;
  fullName?: string;
  name?: string;
  username?: string;
  email: string;
  classNumber?: string;
  phone?: string;
  isActive?: boolean;
};

// a failed list read must not look like an empty school (HUI-010)
const listFailed = (status: number, what: string) =>
  new HttpError(status, `Could not load ${what}.`);

function schoolBase(adminId: string) {
  return `/api/super-admin/schools/${encodeURIComponent(adminId)}`;
}

export async function fetchSchoolWorkspaceDetail(
  schoolAdminId: string,
): Promise<SchoolWorkspaceDetail> {
  const res = await swFetch<{
    profile?: SchoolWorkspaceProfile;
    stats?: { students?: number; teachers?: number };
    productAssignments?: SchoolProductAssignment[];
  }>(`/api/super-admin/admins/${encodeURIComponent(schoolAdminId)}/school-detail`);
  if (!res.ok) return { profile: null, stats: null };
  const d = res.data;
  return {
    profile: d?.profile ?? null,
    stats: {
      students: d?.stats?.students ?? 0,
      teachers: d?.stats?.teachers ?? 0,
    },
    productAssignments: d?.productAssignments,
  };
}

export async function fetchSchoolLicenseAssignments(
  schoolAdminId: string,
): Promise<SchoolProductAssignment[]> {
  const workspace = await swFetch<{
    admin?: { productAssignments?: SchoolProductAssignment[] };
    products?: Product[];
  }>(`${schoolBase(schoolAdminId)}/products/workspace`);
  if (workspace.ok && workspace.data?.admin?.productAssignments?.length) {
    return workspace.data.admin.productAssignments;
  }
  const detail = await fetchSchoolWorkspaceDetail(schoolAdminId);
  return detail.productAssignments || [];
}

export async function fetchSchoolClasses(schoolAdminId: string): Promise<SchoolClassRow[]> {
  const res = await swFetch<SchoolClassRow[] | { classes?: SchoolClassRow[] }>(
    `${schoolBase(schoolAdminId)}/classes`,
  );
  if (!res.ok) throw listFailed(res.status, 'classes');
  const raw = res.data;
  if (Array.isArray(raw)) {
    return raw.map((c) => ({
      ...c,
      id: String(c.id || (c as { _id?: string })._id || ''),
    }));
  }
  return ((raw as { classes?: SchoolClassRow[] }).classes || []).map((c) => ({
    ...c,
    id: String(c.id || (c as { _id?: string })._id || ''),
  }));
}

export async function fetchSchoolStudents(schoolAdminId: string): Promise<SchoolStudent[]> {
  const res = await swFetch<SchoolStudent[]>(`${schoolBase(schoolAdminId)}/students`);
  if (!res.ok) throw listFailed(res.status, 'students');
  const arr = Array.isArray(res.data) ? res.data : [];
  return arr.map((s) => ({
    ...s,
    id: String(s.id || (s as { _id?: string })._id || ''),
    name: s.fullName || s.name,
  }));
}

export async function fetchSchoolTeachers(schoolAdminId: string): Promise<SchoolTeacher[]> {
  const res = await swFetch<SchoolTeacher[]>(`${schoolBase(schoolAdminId)}/teachers`);
  if (!res.ok) throw listFailed(res.status, 'teachers');
  const arr = Array.isArray(res.data) ? res.data : [];
  return arr.map((t) => ({
    ...t,
    id: String(t.id || t._id || ''),
  }));
}

export async function deleteSchoolAdmin(schoolAdminId: string) {
  return swFetch(`/api/super-admin/admins/${encodeURIComponent(schoolAdminId)}`, {
    method: 'DELETE',
  });
}

export async function createSchoolStudent(
  schoolAdminId: string,
  payload: Record<string, unknown>,
) {
  return swFetch(`${schoolBase(schoolAdminId)}/students`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateSchoolStudent(
  schoolAdminId: string,
  studentId: string,
  payload: Record<string, unknown>,
) {
  return swFetch(`${schoolBase(schoolAdminId)}/students/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteSchoolStudent(schoolAdminId: string, studentId: string) {
  return swFetch(`${schoolBase(schoolAdminId)}/students/${encodeURIComponent(studentId)}`, {
    method: 'DELETE',
  });
}

export async function createSchoolTeacher(
  schoolAdminId: string,
  payload: Record<string, unknown>,
) {
  return swFetch(`${schoolBase(schoolAdminId)}/teachers`, {
    method: 'POST',
    body: JSON.stringify({ ...payload, subjects: [] }),
  });
}

export async function updateSchoolTeacher(
  schoolAdminId: string,
  teacherId: string,
  payload: Record<string, unknown>,
) {
  return swFetch(`${schoolBase(schoolAdminId)}/teachers/${encodeURIComponent(teacherId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
}

export async function deleteSchoolTeacher(schoolAdminId: string, teacherId: string) {
  return swFetch(`${schoolBase(schoolAdminId)}/teachers/${encodeURIComponent(teacherId)}`, {
    method: 'DELETE',
  });
}

export async function resetSchoolStudentPassword(
  schoolAdminId: string,
  studentId: string,
  password: string,
) {
  return swFetch(
    `${schoolBase(schoolAdminId)}/students/${encodeURIComponent(studentId)}/reset-password`,
    { method: 'POST', body: JSON.stringify({ password }) },
  );
}

export async function resetSchoolTeacherPassword(
  schoolAdminId: string,
  teacherId: string,
  password: string,
) {
  return swFetch(
    `${schoolBase(schoolAdminId)}/teachers/${encodeURIComponent(teacherId)}/reset-password`,
    { method: 'POST', body: JSON.stringify({ password }) },
  );
}

export async function saveTeacherProductAssignments(
  schoolAdminId: string,
  teacherId: string,
  productAssignments: { productCode: string; classLicenses: { classNumber: string; subjects: string[] }[] }[],
) {
  return swFetch(`${schoolBase(schoolAdminId)}/teachers/${teacherId}/product-assignments`, {
    method: 'PUT',
    body: JSON.stringify({ productAssignments }),
  });
}
