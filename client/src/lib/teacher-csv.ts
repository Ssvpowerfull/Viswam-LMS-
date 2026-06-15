import { schoolAdminApiUrl } from '@/lib/school-admin-api';

export const TEACHER_CSV_HEADERS =
  'name,username,password,phone,department,qualifications,subjects';

export const TEACHER_CSV_EXAMPLE_ROW =
  'John Doe,johndoe,TeacherPass1,9876543210,Mathematics,M.Sc Mathematics,Mathematics';

export const TEACHER_CSV_TEMPLATE_FILENAME = 'teachers-template.csv';

export type TeacherCsvUploadResult = {
  message?: string;
  createdTeachers?: unknown[];
  createdSubjects?: unknown[];
  existingSubjects?: unknown[];
  errors?: string[];
};

export function downloadTeacherCsvTemplate() {
  const content = `${TEACHER_CSV_HEADERS}\n${TEACHER_CSV_EXAMPLE_ROW}\n`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = TEACHER_CSV_TEMPLATE_FILENAME;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function uploadTeachersCsv(
  file: File,
  schoolAdminId?: string | null,
): Promise<{ ok: boolean; message?: string; data?: TeacherCsvUploadResult }> {
  const token = localStorage.getItem('authToken');
  const fd = new FormData();
  fd.append('file', file);
  const url = schoolAdminApiUrl('/teachers/upload', schoolAdminId);

  const res = await fetch(url, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: fd,
  });

  const json = await res.json().catch(() => ({}));
  return {
    ok: res.ok && json.success !== false,
    message: json.message,
    data: json as TeacherCsvUploadResult,
  };
}
