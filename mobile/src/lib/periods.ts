import { apiFetch } from './api';

export type PeriodContentItem = {
  id: string;
  title: string;
  description?: string;
  type?: string;
  contentChannel?: string;
  fileUrl?: string;
  subjectName?: string;
  classNumber?: string;
};

export type PeriodSubtopic = {
  id: string;
  label: string;
  sortOrder: number;
  description?: string;
  contents: PeriodContentItem[];
  contentCount?: number;
};

export type SchoolPeriod = {
  id: string;
  productCode?: string;
  label: string;
  sortOrder: number;
  description?: string;
  subtopics?: PeriodSubtopic[];
  contents: PeriodContentItem[];
  completedContentIds?: string[];
  periodUseSubtopics?: boolean;
  completedCount?: number;
  isPeriodComplete?: boolean;
  canMarkPeriodComplete?: boolean;
};

export async function fetchAdminPeriods(productCode?: string): Promise<SchoolPeriod[]> {
  const q = productCode && productCode !== 'all' ? `?productCode=${encodeURIComponent(productCode)}` : '';
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/admin/periods${q}`);
  if (!res.ok) return [];
  return res.data?.data || [];
}

export async function fetchStudentPeriods(): Promise<SchoolPeriod[]> {
  const res = await apiFetch<{ data?: SchoolPeriod[] }>('/api/student/periods');
  if (!res.ok) return [];
  return res.data?.data || [];
}

export async function fetchTeacherPeriods(productCode?: string): Promise<SchoolPeriod[]> {
  const q = productCode && productCode !== 'all' ? `?productCode=${encodeURIComponent(productCode)}` : '';
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/teacher/periods${q}`);
  if (!res.ok) return [];
  return res.data?.data || [];
}

export async function toggleAdminPeriodContent(
  periodId: string,
  contentId: string,
  completed: boolean,
): Promise<SchoolPeriod[]> {
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/admin/periods/${periodId}/progress`, {
    method: 'PUT',
    body: JSON.stringify({ contentId, completed }),
  });
  if (!res.ok) throw new Error(res.message || 'Failed to update');
  return res.data?.data || [];
}

export async function markAdminPeriodComplete(periodId: string): Promise<SchoolPeriod[]> {
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/admin/periods/${periodId}/mark-complete`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(res.message || 'Failed to mark complete');
  return res.data?.data || [];
}

export async function restudyAdminPeriod(periodId: string): Promise<SchoolPeriod[]> {
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/admin/periods/${periodId}/restudy`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(res.message || 'Failed to reset');
  return res.data?.data || [];
}

export async function toggleTeacherPeriodContent(
  periodId: string,
  contentId: string,
  completed: boolean,
): Promise<SchoolPeriod[]> {
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/teacher/periods/${periodId}/progress`, {
    method: 'PUT',
    body: JSON.stringify({ contentId, completed }),
  });
  if (!res.ok) throw new Error(res.message || 'Failed to update');
  return res.data?.data || [];
}

export async function markTeacherPeriodComplete(periodId: string): Promise<SchoolPeriod[]> {
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/teacher/periods/${periodId}/mark-complete`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(res.message || 'Failed to mark complete');
  return res.data?.data || [];
}

export async function restudyTeacherPeriod(periodId: string): Promise<SchoolPeriod[]> {
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/teacher/periods/${periodId}/restudy`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(res.message || 'Failed to reset');
  return res.data?.data || [];
}
