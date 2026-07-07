import { schoolAdminApiUrl } from '@/lib/school-admin-api';

export type GenerationMode = 'count' | 'section' | 'entire_class';

export type GeneratedStudentRow = {
  studentId: string;
  registrationNumber: string;
  username: string;
  password: string;
  classNumber?: string;
  section?: string;
  school?: string;
  status?: string;
  createdDate?: string;
};

export type GenerateStudentsResult = {
  created: GeneratedStudentRow[];
  csv: string;
  count: number;
};

export function downloadGeneratedStudentsCsv(csv: string, filename?: string) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download =
    filename || `student-logins-${new Date().toISOString().slice(0, 10)}.csv`;
  link.rel = 'noopener';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export async function generateStudentLogins(params: {
  schoolAdminId?: string | null;
  classId: string;
  generationMode: GenerationMode;
  count?: number;
}): Promise<{ ok: boolean; message?: string; data?: GenerateStudentsResult }> {
  const token = localStorage.getItem('authToken');
  const url = schoolAdminApiUrl('/students/generate', params.schoolAdminId);

  const res = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({
      classId: params.classId,
      generationMode: params.generationMode,
      count: params.count,
    }),
  });

  const json = await res.json().catch(() => ({}));
  return {
    ok: res.ok && json.success !== false,
    message: json.message,
    data: json.data,
  };
}

export async function bulkStudentAction(
  action:
    | 'download-credentials'
    | 'reset-temporary-password'
    | 'regenerate-password'
    | 'disable'
    | 'enable'
    | 'delete-generated',
  studentIds: string[],
  schoolAdminId?: string | null,
): Promise<{ ok: boolean; message?: string; data?: { csv?: string; count?: number } }> {
  const token = localStorage.getItem('authToken');
  const pathMap: Record<string, { method: string; path: string }> = {
    'download-credentials': { method: 'POST', path: '/students/bulk/download-credentials' },
    'reset-temporary-password': { method: 'POST', path: '/students/bulk/reset-temporary-password' },
    'regenerate-password': { method: 'POST', path: '/students/bulk/regenerate-password' },
    disable: { method: 'POST', path: '/students/bulk/disable' },
    enable: { method: 'POST', path: '/students/bulk/enable' },
    'delete-generated': { method: 'DELETE', path: '/students/bulk/generated' },
  };
  const spec = pathMap[action];
  const url = schoolAdminApiUrl(spec.path, schoolAdminId);

  const res = await fetch(url, {
    method: spec.method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify({ studentIds }),
  });

  const json = await res.json().catch(() => ({}));
  return {
    ok: res.ok && json.success !== false,
    message: json.message,
    data: json.data,
  };
}
