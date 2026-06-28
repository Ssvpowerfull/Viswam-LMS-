import { Platform } from 'react-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import { pickSpreadsheetFile, uploadMultipartFile } from '@/src/lib/upload-csv-native';

export const STUDENT_CSV_HEADERS =
  'name,username,password,classnumber,section,productcode,phone,email';

export const STUDENT_CSV_EXAMPLE_ROW =
  'John Doe,johndoe,MyPass123,7,A,VISWAM_PRIME,9876543210,john@school.com';

export const STUDENT_CSV_TEMPLATE_FILENAME = 'students-template.csv';

function buildTemplateContent() {
  return `${STUDENT_CSV_HEADERS}\n${STUDENT_CSV_EXAMPLE_ROW}\n`;
}

function triggerWebDownload(href: string, filename: string) {
  const a = document.createElement('a');
  a.href = href;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export async function downloadStudentCsvTemplate(): Promise<void> {
  const filename = STUDENT_CSV_TEMPLATE_FILENAME;
  const content = buildTemplateContent();

  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerWebDownload(url, filename);
    URL.revokeObjectURL(url);
    return;
  }

  await saveCsvToDevice(filename, content, 'Save students template', 'share');
}

export type StudentCsvUploadResult = {
  message?: string;
  createdUsers?: unknown[];
  classesCreated?: number;
  errors?: string[];
};

export async function pickAndUploadStudentsCsv(schoolAdminId: string): Promise<{
  canceled: boolean;
  result?: StudentCsvUploadResult & { created: number };
}> {
  const file = await pickSpreadsheetFile();
  if (!file) {
    return { canceled: true };
  }

  const res = await uploadMultipartFile(
    `/api/super-admin/schools/${encodeURIComponent(schoolAdminId)}/students/upload`,
    file,
  );

  if (!res.ok) {
    throw new Error(res.message || 'CSV upload failed');
  }

  const data = res.data as StudentCsvUploadResult;
  const created = Array.isArray(data.createdUsers) ? data.createdUsers.length : 0;
  return { canceled: false, result: { ...data, created } };
}

export async function uploadStudentsCsv(
  schoolAdminId: string,
  uri: string,
  name: string,
  mimeType: string,
): Promise<StudentCsvUploadResult & { created: number }> {
  const res = await uploadMultipartFile(
    `/api/super-admin/schools/${encodeURIComponent(schoolAdminId)}/students/upload`,
    { uri, name, mimeType },
  );
  if (!res.ok) throw new Error(res.message || 'CSV upload failed');
  const data = res.data as StudentCsvUploadResult;
  const created = Array.isArray(data.createdUsers) ? data.createdUsers.length : 0;
  return { ...data, created };
}
