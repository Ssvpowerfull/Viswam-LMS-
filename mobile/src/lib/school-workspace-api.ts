import { saFetch } from '@/src/lib/super-admin/fetch';
import type { Product } from '@/src/lib/super-admin/products';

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
  studentProductAssignments?: StudentProductAssignment[];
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

export type StudentProductAssignment = {
  productCode: string;
  classLicenses: { classNumber: string; subjects: string[] }[];
};

export type SchoolProductAssignment = {
  productCode: string;
  classesFrom?: string;
  classesTo?: string;
  maxStrength?: number;
  classLicenses?: { classNumber: string; maxStrength: number; subjects?: string[] }[];
};

export type SchoolProductWorkspace = {
  admin?: {
    productAssignments?: SchoolProductAssignment[];
    productCodes?: string[];
    primaryProductCode?: string;
  };
  products?: Product[];
};

function schoolBase(adminId: string) {
  return `/api/super-admin/schools/${encodeURIComponent(adminId)}`;
}

export async function fetchSchoolWorkspaceDetail(
  schoolAdminId: string,
): Promise<SchoolWorkspaceDetail> {
  const res = await saFetch<{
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

/** Licensed products - workspace first, then school-detail / admins list fallback. */
export async function fetchSchoolLicenseAssignments(
  schoolAdminId: string,
): Promise<SchoolProductAssignment[]> {
  const workspace = await fetchSchoolProductWorkspace(schoolAdminId);
  if (workspace?.admin?.productAssignments?.length) {
    return workspace.admin.productAssignments;
  }

  const detail = await fetchSchoolWorkspaceDetail(schoolAdminId);
  if (detail.productAssignments?.length) {
    return detail.productAssignments;
  }

  const list = await saFetch<unknown>('/api/super-admin/admins');
  const raw = list.data;
  const admins = (
    Array.isArray(raw)
      ? raw
      : Array.isArray((raw as { data?: unknown })?.data)
        ? (raw as { data: unknown[] }).data
        : []
  ) as Array<{ id?: string; adminUserId?: string; productAssignments?: SchoolProductAssignment[] }>;

  const match = admins.find(
    (a) =>
      String(a.id) === String(schoolAdminId) ||
      String(a.adminUserId) === String(schoolAdminId),
  );
  if (match?.productAssignments?.length) {
    return match.productAssignments;
  }

  return [];
}

export async function createSchoolStudent(
  schoolAdminId: string,
  payload: {
    fullName: string;
    username: string;
    email?: string;
    password: string;
    classNumber: string;
    section?: string;
    phone?: string;
    productCode: string;
    productAssignments?: StudentProductAssignment[];
    abacusEnabled?: boolean;
    category?: string;
    level?: string;
  },
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`${schoolBase(schoolAdminId)}/students`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function createSchoolTeacher(
  schoolAdminId: string,
  payload: {
    fullName: string;
    username: string;
    email?: string;
    password: string;
    phone?: string;
    department: string;
    qualifications?: string;
    productAssignments: {
      productCode: string;
      classLicenses: { classNumber: string; subjects: string[] }[];
    }[];
    abacusEnabled?: boolean;
    category?: string;
    level?: string;
  },
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`${schoolBase(schoolAdminId)}/teachers`, {
    method: 'POST',
    body: JSON.stringify({
      ...payload,
      subjects: [],
    }),
  });
  return { ok: res.ok, message: res.message };
}

export async function resetSchoolStudentPassword(
  schoolAdminId: string,
  studentId: string,
  password: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`${schoolBase(schoolAdminId)}/students/${encodeURIComponent(studentId)}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  return { ok: res.ok, message: res.message };
}

export async function resetSchoolTeacherPassword(
  schoolAdminId: string,
  teacherId: string,
  password: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`${schoolBase(schoolAdminId)}/teachers/${encodeURIComponent(teacherId)}/reset-password`, {
    method: 'POST',
    body: JSON.stringify({ password }),
  });
  return { ok: res.ok, message: res.message };
}

export async function updateSchoolTeacher(
  schoolAdminId: string,
  teacherId: string,
  payload: {
    fullName: string;
    username?: string;
    phone?: string;
    department?: string;
    qualifications?: string;
    isActive?: boolean;
    abacusEnabled?: boolean;
    category?: string;
    level?: string;
    password?: string;
  },
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`${schoolBase(schoolAdminId)}/teachers/${encodeURIComponent(teacherId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function updateSchoolStudent(
  schoolAdminId: string,
  studentId: string,
  payload: {
    productAssignments?: StudentProductAssignment[];
    fullName: string;
    classNumber?: string;
    phone?: string;
    isActive?: boolean;
    abacusEnabled?: boolean;
    category?: string;
    level?: string;
    password?: string;
  },
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`${schoolBase(schoolAdminId)}/students/${encodeURIComponent(studentId)}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  return { ok: res.ok, message: res.message };
}

export async function deleteSchoolStudent(
  schoolAdminId: string,
  studentId: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`${schoolBase(schoolAdminId)}/students/${encodeURIComponent(studentId)}`, {
    method: 'DELETE',
  });
  return { ok: res.ok, message: res.message };
}

export async function fetchSchoolTeachers(schoolAdminId: string): Promise<SchoolTeacher[]> {
  const res = await saFetch<SchoolTeacher[] | SchoolTeacher[]>(`${schoolBase(schoolAdminId)}/teachers`);
  const raw = res.data;
  const arr = Array.isArray(raw) ? raw : [];
  return arr.map((t) => ({
    ...t,
    id: String(t.id || t._id || ''),
  }));
}

export async function fetchSchoolClasses(schoolAdminId: string): Promise<SchoolClassRow[]> {
  const res = await saFetch<SchoolClassRow[] | { classes?: SchoolClassRow[] }>(
    `${schoolBase(schoolAdminId)}/classes`,
  );
  const raw = res.data;
  if (Array.isArray(raw)) {
    return raw.map((c) => ({ ...c, id: String((c as SchoolClassRow).id || (c as { _id?: string })._id || '') }));
  }
  const nested = raw as { classes?: SchoolClassRow[] };
  return (nested.classes || []).map((c) => ({
    ...c,
    id: String(c.id || (c as { _id?: string })._id || ''),
  }));
}

export async function fetchSchoolStudents(schoolAdminId: string): Promise<SchoolStudent[]> {
  const res = await saFetch<SchoolStudent[]>(`${schoolBase(schoolAdminId)}/students`);
  const arr = Array.isArray(res.data) ? res.data : [];
  return arr.map((s) => ({
    ...s,
    id: String(s.id || (s as { _id?: string })._id || ''),
    name: s.fullName || s.name,
  }));
}

export async function fetchSchoolProductWorkspace(
  schoolAdminId: string,
): Promise<SchoolProductWorkspace | null> {
  const res = await saFetch<SchoolProductWorkspace>(
    `${schoolBase(schoolAdminId)}/products/workspace`,
  );
  if (!res.ok) return null;
  return res.data;
}

export async function saveTeacherProductAssignments(
  schoolAdminId: string,
  teacherId: string,
  productAssignments: { productCode: string; classLicenses: { classNumber: string; subjects: string[] }[] }[],
): Promise<{ ok: boolean; message?: string }> {
  const res = await saFetch(`${schoolBase(schoolAdminId)}/teachers/${teacherId}/product-assignments`, {
    method: 'PUT',
    body: JSON.stringify({ productAssignments }),
  });
  return { ok: res.ok, message: res.message };
}
