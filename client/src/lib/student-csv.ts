import { downloadTextFile } from '@/lib/download-text-file';
import { schoolAdminApiUrl } from '@/lib/school-admin-api';

export const STUDENT_CSV_HEADERS =
  'name,username,password,classnumber,section,productcode,phone,email,rollnumber';

export const STUDENT_CSV_EXAMPLE_ROW =
  'John Doe,johndoe,MyPass123,7,A,VISWAM_PRIME,9876543210,john@school.com,101';

export const STUDENT_CSV_TEMPLATE_FILENAME = 'students-template.csv';

export type StudentCsvUploadResult = {
  message?: string;
  createdUsers?: unknown[];
  classesCreated?: number;
  errors?: string[];
};

export function downloadStudentCsvTemplate() {
  const content = `${STUDENT_CSV_HEADERS}\n${STUDENT_CSV_EXAMPLE_ROW}\n`;
  void downloadTextFile(STUDENT_CSV_TEMPLATE_FILENAME, content);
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
