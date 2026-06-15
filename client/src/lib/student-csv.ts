import { API_BASE_URL } from '@/lib/api-config';
import { schoolAdminApiUrl } from '@/lib/school-admin-api';

export const STUDENT_CSV_HEADERS =
  'name,username,classnumber,section,phone,password,email,productcode';

export const STUDENT_CSV_EXAMPLE_ROW =
  'John Doe,johndoe,7,A,9876543210,MyPass123,john@school.com,MATH_WORKBOOK_G6';

export const STUDENT_CSV_TEMPLATE_FILENAME = 'students-template.csv';

export type StudentCsvUploadResult = {
  message?: string;
  createdUsers?: unknown[];
  classesCreated?: number;
  errors?: string[];
};

export function downloadStudentCsvTemplate() {
  const content = `${STUDENT_CSV_HEADERS}\n${STUDENT_CSV_EXAMPLE_ROW}\n`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = STUDENT_CSV_TEMPLATE_FILENAME;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function uploadStudentsCsv(
  file: File,
  schoolAdminId?: string | null,
): Promise<{ ok: boolean; message?: string; data?: StudentCsvUploadResult }> {
  const token = localStorage.getItem('authToken');
  const fd = new FormData();
  fd.append('file', file);
  const url = schoolAdminApiUrl('/students/upload', schoolAdminId);

  const res = await fetch(url, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: fd,
  });

  const json = await res.json().catch(() => ({}));
  return {
    ok: res.ok && json.success !== false,
    message: json.message,
    data: json as StudentCsvUploadResult,
  };
}
