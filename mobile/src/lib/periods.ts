import { loadFailed } from './http-error';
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

const PERIODS_CACHE_TTL_MS = 45_000;
const periodsCache = new Map<string, { at: number; data: SchoolPeriod[] }>();
const periodsInflight = new Map<string, Promise<SchoolPeriod[]>>();

export function invalidatePeriodsCache() {
  periodsCache.clear();
  periodsInflight.clear();
}

async function fetchPeriodsCached(path: string): Promise<SchoolPeriod[]> {
  const hit = periodsCache.get(path);
  if (hit && Date.now() - hit.at < PERIODS_CACHE_TTL_MS) {
    return hit.data;
  }
  const pending = periodsInflight.get(path);
  if (pending) return pending;

  const request = (async () => {
    try {
      const res = await apiFetch<{ data?: SchoolPeriod[] }>(path);
      // Failures are not cached: the next call retries instead of serving a fake empty list.
      if (!res.ok) throw loadFailed(res, 'periods');
      const rows = Array.isArray(res.data?.data) ? res.data.data : [];
      periodsCache.set(path, { at: Date.now(), data: rows });
      return rows;
    } finally {
      periodsInflight.delete(path);
    }
  })();

  periodsInflight.set(path, request);
  return request;
}

export async function fetchAdminPeriods(productCode?: string): Promise<SchoolPeriod[]> {
  const q = productCode && productCode !== 'all' ? `?productCode=${encodeURIComponent(productCode)}` : '';
  return fetchPeriodsCached(`/api/admin/periods${q}`);
}

export async function fetchStudentPeriods(): Promise<SchoolPeriod[]> {
  return fetchPeriodsCached('/api/student/periods');
}

export async function fetchTeacherPeriods(productCode?: string): Promise<SchoolPeriod[]> {
  const q = productCode && productCode !== 'all' ? `?productCode=${encodeURIComponent(productCode)}` : '';
  return fetchPeriodsCached(`/api/teacher/periods${q}`);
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
  invalidatePeriodsCache();
  return res.data?.data || [];
}

export async function markAdminPeriodComplete(periodId: string): Promise<SchoolPeriod[]> {
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/admin/periods/${periodId}/mark-complete`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(res.message || 'Failed to mark complete');
  invalidatePeriodsCache();
  return res.data?.data || [];
}

export async function restudyAdminPeriod(periodId: string): Promise<SchoolPeriod[]> {
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/admin/periods/${periodId}/restudy`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(res.message || 'Failed to reset period');
  invalidatePeriodsCache();
  return res.data?.data || [];
}

export async function toggleTeacherPeriodContent(
  periodId: string,
  contentId: string,
  completed: boolean,
  productCode?: string,
): Promise<SchoolPeriod[]> {
  const q = productCode && productCode !== 'all' ? `?productCode=${encodeURIComponent(productCode)}` : '';
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/teacher/periods/${periodId}/progress${q}`, {
    method: 'PUT',
    body: JSON.stringify({ contentId, completed }),
  });
  if (!res.ok) throw new Error(res.message || 'Failed to update');
  invalidatePeriodsCache();
  return res.data?.data || [];
}

export async function markTeacherPeriodComplete(
  periodId: string,
  productCode?: string,
): Promise<SchoolPeriod[]> {
  const q = productCode && productCode !== 'all' ? `?productCode=${encodeURIComponent(productCode)}` : '';
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/teacher/periods/${periodId}/mark-complete${q}`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(res.message || 'Failed to mark complete');
  invalidatePeriodsCache();
  return res.data?.data || [];
}

export async function restudyTeacherPeriod(periodId: string, productCode?: string): Promise<SchoolPeriod[]> {
  const q = productCode && productCode !== 'all' ? `?productCode=${encodeURIComponent(productCode)}` : '';
  const res = await apiFetch<{ data?: SchoolPeriod[] }>(`/api/teacher/periods/${periodId}/restudy${q}`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error(res.message || 'Failed to reset period');
  invalidatePeriodsCache();
  return res.data?.data || [];
}
