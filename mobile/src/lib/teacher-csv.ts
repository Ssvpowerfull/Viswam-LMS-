import { Platform } from 'react-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import { pickSpreadsheetFile, uploadMultipartFile } from '@/src/lib/upload-csv-native';

export const TEACHER_CSV_HEADERS =
  'name,username,password,productcode,classnumbers,subjects,phone,email,qualifications';

export const TEACHER_CSV_EXAMPLE_ROW =
  'John Doe,johndoe,TeacherPass1,VISWAM_PRIME,"6,7","Mathematics,Science",9876543210,john@school.com,M.Sc Mathematics';

export const TEACHER_CSV_TEMPLATE_FILENAME = 'teachers-template.csv';

function buildTemplateContent() {
  return `${TEACHER_CSV_HEADERS}\n${TEACHER_CSV_EXAMPLE_ROW}\n`;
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

export async function downloadTeacherCsvTemplate(): Promise<void> {
  const filename = TEACHER_CSV_TEMPLATE_FILENAME;
  const content = buildTemplateContent();

  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerWebDownload(url, filename);
    URL.revokeObjectURL(url);
    return;
  }

  await saveCsvToDevice(filename, content, 'Save teachers template', 'share');
}

export type TeacherCsvUploadResult = {
  message?: string;
  createdTeachers?: unknown[];
  createdSubjects?: unknown[];
  errors?: string[];
};

export async function pickAndUploadTeachersCsv(schoolAdminId: string): Promise<{
  canceled: boolean;
  result?: TeacherCsvUploadResult & { created: number };
}> {
  const file = await pickSpreadsheetFile();
  if (!file) {
    return { canceled: true };
  }

  const res = await uploadMultipartFile(
    `/api/super-admin/schools/${encodeURIComponent(schoolAdminId)}/teachers/upload`,
    file,
  );

  if (!res.ok) {
    throw new Error(
      res.message ||
        (typeof res.data.hint === 'string' ? res.data.hint : undefined) ||
        `CSV upload failed (${res.status})`,
    );
  }

  const data = res.data as TeacherCsvUploadResult;
  const created = Array.isArray(data.createdTeachers) ? data.createdTeachers.length : 0;
  return { canceled: false, result: { ...data, created } };
}
