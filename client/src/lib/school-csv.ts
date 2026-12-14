import { API_BASE_URL } from '@/lib/api-config';
import { downloadTextFile } from '@/lib/download-text-file';

// HUI-014: templates are header-only — no sample identities or passwords to import by mistake.
export const SCHOOL_CSV_HEADERS =
  'admin_name,username,password,school_name,school_code,state,district,city,product_code';

/** Static file — triggers a direct browser download (no blob JS). */
export const SCHOOL_CSV_TEMPLATE_PATH = '/schools-template.csv';

/** Authenticated API — same file with Content-Disposition attachment. */
export const SCHOOL_CSV_TEMPLATE_API = `${API_BASE_URL}/api/super-admin/admins/csv-template`;

export type SchoolCsvUploadResult = {
  created: number;
  totalRows: number;
  errors: string[];
  createdSchools?: { schoolId: string; adminId: string; schoolName: string; username: string }[];
};

export function downloadSchoolCsvTemplate() {
  const content = `${SCHOOL_CSV_HEADERS}\n`;
  void downloadTextFile('schools-template.csv', content);
}

export async function uploadSchoolsCsv(file: File): Promise<{
  ok: boolean;
  message?: string;
  data?: SchoolCsvUploadResult;
}> {
  const token = localStorage.getItem('authToken');
  const fd = new FormData();
  fd.append('file', file);

  const res = await fetch(`${API_BASE_URL}/api/super-admin/admins/upload`, {
    method: 'POST',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: fd,
  });

  const json = await res.json().catch(() => ({}));
  return {
    ok: res.ok && json.success !== false,
    message: json.message,
    data: json as SchoolCsvUploadResult,
  };
}
