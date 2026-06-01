import { abacusFetch, abacusFetchData } from './fetch';
import type {
  AbacusCategory,
  AbacusSchool,
  AbacusStudent,
  AbacusTeacher,
  AbacusTeacherStudentCandidate,
} from './types';

export const ABACUS_CSV_TEACHER_HEADERS = 'name,email,password,phone,category,level';
export const ABACUS_CSV_STUDENT_HEADERS = 'name,email,password,class,category,level';

export function suggestAbacusEmail(name: string): string {
  const slug = String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
  return slug ? `${slug}@abacus.com` : '';
}

export async function fetchAbacusCatalog(): Promise<AbacusCategory[]> {
  const rows = await abacusFetchData<AbacusCategory[]>('/abacus/catalog');
  return rows || [];
}

export async function addAbacusCategory(name: string): Promise<AbacusCategory[]> {
  const rows = await abacusFetchData<AbacusCategory[]>('/abacus/catalog/categories', {
    method: 'POST',
    body: JSON.stringify({ name }),
  });
  return rows || [];
}

export async function addAbacusLevel(category: string, level: string): Promise<AbacusCategory[]> {
  const rows = await abacusFetchData<AbacusCategory[]>('/abacus/catalog/levels', {
    method: 'POST',
    body: JSON.stringify({ category, level }),
  });
  return rows || [];
}

export async function fetchAbacusSchools(): Promise<AbacusSchool[]> {
  const rows = await abacusFetchData<AbacusSchool[]>('/abacus/schools');
  return rows || [];
}

export async function createAbacusSchool(body: Partial<AbacusSchool>): Promise<AbacusSchool> {
  return abacusFetchData<AbacusSchool>('/abacus/schools', {
    method: 'POST',
    body: JSON.stringify(body),
  });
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
