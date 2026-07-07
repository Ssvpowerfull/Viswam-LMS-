import { Platform } from 'react-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import { pickSpreadsheetFile, uploadMultipartFile } from '@/src/lib/upload-csv-native';

export const SCHOOL_CSV_HEADERS =
  'admin_name,username,password,school_name,school_code,state,district,city,product_code';

export const SCHOOL_CSV_EXAMPLE_ROW =
  'John Doe,john_doe,Secret@123,Green Valley School,GREEN_VALLEY,Telangana,Rangareddy,Hyderabad,ASLI_EXCLUSIVE';

export const SCHOOL_CSV_TEMPLATE_FILENAME = 'schools-template.csv';

function buildTemplateContent() {
  return `${SCHOOL_CSV_HEADERS}\n${SCHOOL_CSV_EXAMPLE_ROW}\n`;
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

export async function downloadSchoolCsvTemplate(): Promise<void> {
  const filename = SCHOOL_CSV_TEMPLATE_FILENAME;
  const content = buildTemplateContent();

  if (Platform.OS === 'web') {
    const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    triggerWebDownload(url, filename);
    URL.revokeObjectURL(url);
    return;
  }

  await saveCsvToDevice(filename, content, 'Save schools template', 'share');
}

export type SchoolCsvUploadResult = {
  created: number;
  totalRows: number;
  errors: string[];
};

export async function pickAndUploadSchoolsCsv(): Promise<{
  canceled: boolean;
  result?: SchoolCsvUploadResult;
}> {
  const file = await pickSpreadsheetFile();
  if (!file) {
    return { canceled: true };
  }

  const res = await uploadMultipartFile('/api/super-admin/admins/upload', file);
  if (!res.ok) {
    throw new Error(
      res.message ||
        (typeof res.data.hint === 'string' ? res.data.hint : undefined) ||
        `CSV upload failed (${res.status})`,
    );
  }

  const data = res.data as SchoolCsvUploadResult & { createdSchools?: unknown[] };
  return {
    canceled: false,
    result: {
      created: Number(data.created) || 0,
      totalRows: Number(data.totalRows) || 0,
      errors: Array.isArray(data.errors) ? data.errors : [],
    },
  };
}

export async function uploadSchoolsCsv(
  uri: string,
  name: string,
  mimeType: string,
): Promise<SchoolCsvUploadResult> {
  const res = await uploadMultipartFile('/api/super-admin/admins/upload', { uri, name, mimeType });
  if (!res.ok) throw new Error(res.message || 'CSV upload failed');
  const data = res.data as SchoolCsvUploadResult;
  return {
    created: Number(data.created) || 0,
    totalRows: Number(data.totalRows) || 0,
    errors: Array.isArray(data.errors) ? data.errors : [],
  };
}
