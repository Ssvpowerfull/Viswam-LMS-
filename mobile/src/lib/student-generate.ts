import { Platform } from 'react-native';
import { saveCsvToDevice } from '@/src/lib/save-csv-download';
import { saFetch } from '@/src/lib/super-admin/fetch';

export type GenerationMode = 'count' | 'section' | 'entire_class';

export type GenerateStudentsResult = {
  created: Array<Record<string, string>>;
  csv: string;
  count: number;
};

export async function downloadGeneratedStudentsCsv(csv: string, filename?: string) {
  const name = filename || `student-logins-${new Date().toISOString().slice(0, 10)}.csv`;
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return;
  }
  await saveCsvToDevice(name, csv, 'Save student logins CSV', 'downloads');
}

export async function generateStudentLogins(
  schoolAdminId: string,
  params: {
    classId: string;
    generationMode: GenerationMode;
    count?: number;
    category?: string;
    level?: string;
    abacusEnabled?: boolean;
  },
): Promise<{ ok: boolean; message?: string; data?: GenerateStudentsResult }> {
  const res = await saFetch<GenerateStudentsResult>(
    `/api/super-admin/schools/${encodeURIComponent(schoolAdminId)}/students/generate`,
    {
      method: 'POST',
      body: JSON.stringify({
        classId: params.classId,
        generationMode: params.generationMode,
        count: params.count,
        ...(params.abacusEnabled || (params.category && params.level)
          ? {
              abacusEnabled: true,
              category: params.category,
              level: params.level,
            }
          : {}),
      }),
    },
  );

  if (!res.ok) {
    return { ok: false, message: res.message || 'Generation failed' };
  }

  return { ok: true, data: res.data, message: res.message };
}

export async function fetchClassCapacityRemaining(
  schoolAdminId: string,
  classId: string,
  productCode: string,
): Promise<number | null> {
  const q = new URLSearchParams({ classId, productCode });
  const res = await saFetch<{ remaining?: number }>(
    `/api/super-admin/schools/${encodeURIComponent(schoolAdminId)}/products/capacity?${q}`,
  );
  if (!res.ok) return null;
  return typeof res.data?.remaining === 'number' ? res.data.remaining : null;
}
