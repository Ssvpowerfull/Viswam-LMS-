import { API_BASE_URL } from '@/lib/api-config';

export const SCHOOL_CSV_HEADERS =
  'admin_name,username,password,school_name,school_code,city,district,state,product_code,classes_from,classes_to,max_students,contact_email,contact_person,phone,secondary_contact_person,secondary_contact_phone,door_no,street,area,pin,medium,school_type,total_strength';

export const SCHOOL_CSV_EXAMPLE_ROW =
  'John Doe,john_doe,Secret@123,Green Valley School,GREEN_VALLEY,Hyderabad,Rangareddy,Telangana,ASLI_EXCLUSIVE,1,10,40,john@school.in,John Doe,9876543210,,,12,Main Road,Banjara Hills,500034,English,Private,400';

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
  const content = `${SCHOOL_CSV_HEADERS}\n${SCHOOL_CSV_EXAMPLE_ROW}\n`;
  const blob = new Blob([content], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'schools-template.csv';
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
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
