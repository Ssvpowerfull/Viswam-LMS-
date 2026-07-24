import { normalizeAbacusLoginId } from '../abacus-api';
import { abacusFetch, abacusFetchData } from './fetch';
import type {
  AbacusCategory,
  AbacusSchool,
  AbacusStudent,
  AbacusTeacher,
  AbacusTeacherStudentCandidate,
  CreateAbacusSchoolInput,
  CreateAbacusSchoolResult,
  UpdateAbacusSchoolInput,
} from './types';

export const ABACUS_CSV_TEACHER_HEADERS = 'name,password,phone,category,level';
export const ABACUS_CSV_STUDENT_HEADERS = 'name,password,class,category,level';

const INVALID_CATALOG_LEVELS = new Set(['l1']);

export function sanitizeAbacusCatalog(categories: AbacusCategory[]): AbacusCategory[] {
  const categoryNames = new Set(
    categories.map((c) => c.name.trim().toLowerCase()).filter(Boolean),
  );
  return categories.map((c) => ({
    name: c.name,
    levels: (c.levels || []).filter((level) => {
      const norm = level.trim();
      if (!norm) return false;
      const lower = norm.toLowerCase();
      return !categoryNames.has(lower) && !INVALID_CATALOG_LEVELS.has(lower);
    }),
  }));
}

export function abacusDisplayUsername(person: { username?: string; email?: string }): string {
  if (person.username) return person.username;
  return normalizeAbacusLoginId(String(person.email || '')) || String(person.email || '').trim();
}

export function matchAbacusTeacherByLmsLogin(
  abacusTeachers: AbacusTeacher[],
  lmsTeacher: { username?: string; email?: string },
): AbacusTeacher | null {
  const keys = new Set(
    [lmsTeacher.username, lmsTeacher.email]
      .map((v) => normalizeAbacusLoginId(String(v || '')))
      .filter(Boolean),
  );
  if (!keys.size) return null;
  return (
    abacusTeachers.find((t) => {
      const u = normalizeAbacusLoginId(String(t.username || ''));
      const e = normalizeAbacusLoginId(String(t.email || ''));
      return (u && keys.has(u)) || (e && keys.has(e));
    }) || null
  );
}

export function getSchoolLetterPrefix(school?: {
  name?: string;
  schoolCode?: string;
} | null): string {
  const name = String(school?.name || '').trim();
  const code = String(school?.schoolCode || '').trim();
  const fromName = name.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (fromName.length >= 4) return fromName.slice(0, 4);
  const fromCode = code.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (fromCode.length >= 4) return fromCode.slice(0, 4);
  return `${fromName}${fromCode}`.slice(0, 4).padEnd(4, 'X');
}

export function getStudentUsernameBase(school?: {
  name?: string;
  schoolCode?: string;
} | null): string {
  return `${getSchoolLetterPrefix(school)}ABS`;
}

export function getTeacherUsernameBase(school?: {
  name?: string;
  schoolCode?: string;
} | null): string {
  return `${getSchoolLetterPrefix(school)}ABStech`;
}

export function previewNextAbacusUsernameLocal(
  role: 'student' | 'teacher',
  people: Array<{ username?: string; email?: string }> = [],
  school?: { name?: string; schoolCode?: string } | null,
): string {
  if (role === 'teacher') {
    const base = getTeacherUsernameBase(school);
    const re = new RegExp(`^${base}(\\d{3})$`, 'i');
    let max = 0;
    for (const p of people) {
      const u = abacusDisplayUsername(p);
      const m = u.match(re);
      if (m) max = Math.max(max, parseInt(m[1], 10));
    }
    return `${base}${String(max + 1).padStart(3, '0')}`;
  }
  const base = getStudentUsernameBase(school);
  const re = new RegExp(`^${base}(\\d{5})$`, 'i');
  let max = 0;
  for (const p of people) {
    const u = abacusDisplayUsername(p);
    const m = u.match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  }
  return `${base}${String(max + 1).padStart(5, '0')}`;
}

export async function fetchNextAbacusUsername(
  schoolId: string,
  role: 'student' | 'teacher',
): Promise<string> {
  const data = await abacusFetchData<{ username?: string }>(
    `/abacus/schools/${schoolId}/next-username?role=${role}`,
  );
  const username = String(data?.username || '').trim();
  if (!username) throw new Error('Username preview unavailable');
  return username;
}

export async function fetchAbacusCatalog(): Promise<AbacusCategory[]> {
  const rows = await abacusFetchData<AbacusCategory[]>('/abacus/catalog');
  return sanitizeAbacusCatalog(rows || []);
}

export async function addAbacusCategory(name: string): Promise<AbacusCategory[]> {
  const rows = await abacusFetchData<AbacusCategory[]>('/abacus/catalog/categories', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return sanitizeAbacusCatalog(rows || []);
}

export async function addAbacusLevel(category: string, level: string): Promise<AbacusCategory[]> {
  const rows = await abacusFetchData<AbacusCategory[]>('/abacus/catalog/levels', {
    method: 'POST',
    body: JSON.stringify({ category, level }),
  });
  return sanitizeAbacusCatalog(rows || []);
}

export async function fetchAbacusSchools(): Promise<AbacusSchool[]> {
  const rows = await abacusFetchData<AbacusSchool[]>('/abacus/schools');
  return rows || [];
}

export async function fetchAbacusSchoolByLmsAdmin(lmsAdminId: string): Promise<AbacusSchool | null> {
  const data = await abacusFetchData<AbacusSchool | null>(
    `/abacus/schools/by-lms-admin/${encodeURIComponent(lmsAdminId)}`,
  );
  return data ?? null;
}

export async function upsertAbacusSchoolForLmsAdmin(
  lmsAdminId: string,
  body: { category: string; level: string },
): Promise<AbacusSchool> {
  return abacusFetchData<AbacusSchool>(
    `/abacus/schools/by-lms-admin/${encodeURIComponent(lmsAdminId)}`,
    { method: 'PUT', body: JSON.stringify(body) },
  );
}

export async function fetchPreviewSchoolLoginUsername(
  name: string,
  schoolCode: string,
  role: 'teacher' | 'student' = 'teacher',
): Promise<string> {
  const params = new URLSearchParams({
    name: name.trim(),
    schoolCode: schoolCode.trim().toUpperCase(),
    role,
  });
  const data = await abacusFetchData<{ username?: string }>(
    `/abacus/preview-login-username?${params.toString()}`,
  );
  const username = String(data?.username || '').trim();
  if (!username) throw new Error('Username preview unavailable');
  return username;
}

export async function createAbacusSchool(body: CreateAbacusSchoolInput): Promise<CreateAbacusSchoolResult> {
  const payload = { ...body };
  if (!payload.username?.trim()) delete payload.username;
  return abacusFetchData<CreateAbacusSchoolResult>('/abacus/schools', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function updateAbacusSchool(
  id: string,
  body: UpdateAbacusSchoolInput,
): Promise<AbacusSchool> {
  return abacusFetchData<AbacusSchool>(`/abacus/schools/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function deleteAbacusSchool(id: string): Promise<void> {
  await abacusFetchData(`/abacus/schools/${id}`, { method: 'DELETE' });
}

export async function uploadAbacusTeachersCsv(
  schoolId: string,
  uri: string,
  name: string,
  mimeType: string,
): Promise<{ created: number; errors: string[] }> {
  const fd = new FormData();
  fd.append('file', { uri, name, type: mimeType } as unknown as Blob);
  const res = await abacusFetch<{ created: number; errors: string[] }>(
    `/abacus/schools/${schoolId}/teachers/csv`,
    { method: 'POST', body: fd },
  );
  if (!res.ok) throw new Error(res.message || 'CSV upload failed');
  return res.data || { created: 0, errors: [] };
}

export async function uploadAbacusStudentsCsv(
  schoolId: string,
  uri: string,
  name: string,
  mimeType: string,
): Promise<{ created: number; errors: string[] }> {
  const fd = new FormData();
  fd.append('file', { uri, name, type: mimeType } as unknown as Blob);
  const res = await abacusFetch<{ created: number; errors: string[] }>(
    `/abacus/schools/${schoolId}/students/csv`,
    { method: 'POST', body: fd },
  );
  if (!res.ok) throw new Error(res.message || 'CSV upload failed');
  return res.data || { created: 0, errors: [] };
}

export async function fetchAbacusTeachers(schoolId: string): Promise<AbacusTeacher[]> {
  const rows = await abacusFetchData<AbacusTeacher[]>(`/abacus/schools/${schoolId}/teachers`);
  return rows || [];
}

export async function createAbacusTeacher(
  schoolId: string,
  body: Record<string, string>,
): Promise<AbacusTeacher> {
  return abacusFetchData<AbacusTeacher>(`/abacus/schools/${schoolId}/teachers`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function updateAbacusTeacher(
  id: string,
  body: Record<string, string>,
): Promise<AbacusTeacher> {
  return abacusFetchData<AbacusTeacher>(`/abacus/teachers/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function deleteAbacusTeacher(id: string): Promise<void> {
  await abacusFetchData(`/abacus/teachers/${id}`, { method: 'DELETE' });
}

export async function fetchAbacusTeacherStudents(
  teacherId: string,
): Promise<AbacusTeacherStudentCandidate[]> {
  const rows = await abacusFetchData<AbacusTeacherStudentCandidate[]>(
    `/abacus/teachers/${teacherId}/students`,
  );
  return rows || [];
}

export async function assignAbacusStudentsToTeacher(
  teacherId: string,
  studentIds: string[],
): Promise<AbacusStudent[]> {
  const rows = await abacusFetchData<AbacusStudent[]>(`/abacus/teachers/${teacherId}/students`, {
    method: 'PUT',
    body: JSON.stringify({ studentIds }),
  });
  return rows || [];
}

export async function fetchAbacusStudents(schoolId: string): Promise<AbacusStudent[]> {
  const rows = await abacusFetchData<AbacusStudent[]>(`/abacus/schools/${schoolId}/students`);
  return rows || [];
}

export async function createAbacusStudent(
  schoolId: string,
  body: Record<string, string>,
): Promise<AbacusStudent> {
  return abacusFetchData<AbacusStudent>(`/abacus/schools/${schoolId}/students`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function updateAbacusStudent(
  id: string,
  body: Record<string, string>,
): Promise<AbacusStudent> {
  return abacusFetchData<AbacusStudent>(`/abacus/students/${id}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export async function deleteAbacusStudent(id: string): Promise<void> {
  await abacusFetchData(`/abacus/students/${id}`, { method: 'DELETE' });
}
