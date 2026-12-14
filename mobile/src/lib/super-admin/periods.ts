import { loadFailed } from '../http-error';
import { saFetch } from './fetch';

export type PeriodContentItem = {
  id: string;
  title: string;
  type?: string;
  contentChannel?: string;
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

export type ProductPeriod = {
  id: string;
  productCode: string;
  label: string;
  sortOrder: number;
  description?: string;
  periodUseSubtopics?: boolean;
  subtopics?: PeriodSubtopic[];
  contents: PeriodContentItem[];
  contentCount?: number;
};

export type PeriodContentOption = {
  id: string;
  title: string;
  type?: string;
  contentChannel?: string;
  subjectName?: string;
  classNumber?: string;
};

export type PeriodAssignSource = 'studio' | 'ott';

export async function fetchProductPeriods(productCode: string): Promise<ProductPeriod[]> {
  const res = await saFetch<ProductPeriod[]>(
    `/api/super-admin/periods?productCode=${encodeURIComponent(productCode)}`,
  );
  if (!res.ok) throw loadFailed(res, 'periods');
  return Array.isArray(res.data) ? res.data : [];
}

export async function searchPeriodContentOptions(
  productCode: string,
  query: string,
  opts?: { classNumber?: string; subjectId?: string; source?: PeriodAssignSource },
): Promise<PeriodContentOption[]> {
  const params = new URLSearchParams({ productCode });
  if (query.trim()) params.set('q', query.trim());
  if (opts?.classNumber) params.set('classNumber', opts.classNumber);
  if (opts?.subjectId) params.set('subjectId', opts.subjectId);
  if (opts?.source) params.set('source', opts.source);
  const res = await saFetch<PeriodContentOption[]>(
    `/api/super-admin/periods/content-options?${params}`,
  );
  return res.ok && Array.isArray(res.data) ? res.data : [];
}

export async function createProductPeriod(payload: {
  productCode: string;
  label: string;
  description?: string;
}): Promise<ProductPeriod | null> {
  const res = await saFetch<ProductPeriod>('/api/super-admin/periods', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(res.message || 'Failed to create period');
  return res.data as ProductPeriod;
}

export async function deleteProductPeriod(id: string): Promise<void> {
  const res = await saFetch(`/api/super-admin/periods/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error(res.message || 'Failed to delete');
}

export async function createProductPeriodSubtopic(
  periodId: string,
  payload: { label: string; description?: string },
): Promise<ProductPeriod | null> {
  const res = await saFetch<ProductPeriod>(`/api/super-admin/periods/${periodId}/subtopics`, {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) throw new Error(res.message || 'Failed to create subtopic');
  return res.data as ProductPeriod;
}

export async function deleteProductPeriodSubtopic(
  periodId: string,
  subtopicId: string,
): Promise<void> {
  const res = await saFetch(
    `/api/super-admin/periods/${periodId}/subtopics/${subtopicId}`,
    { method: 'DELETE' },
  );
  if (!res.ok) throw new Error(res.message || 'Failed to delete subtopic');
}

export async function setProductPeriodSubtopicContents(
  periodId: string,
  subtopicId: string,
  productCode: string,
  contentIds: string[],
): Promise<void> {
  const res = await saFetch(
    `/api/super-admin/periods/${periodId}/subtopics/${subtopicId}/contents`,
    {
      method: 'PUT',
      body: JSON.stringify({ productCode, contentIds }),
    },
  );
  if (!res.ok) throw new Error(res.message || 'Failed to save subtopic contents');
}

/** @deprecated Use subtopics - legacy flat period content */
export async function setProductPeriodContents(
  periodId: string,
  productCode: string,
  contentIds: string[],
): Promise<void> {
  const res = await saFetch(`/api/super-admin/periods/${periodId}/contents`, {
    method: 'PUT',
    body: JSON.stringify({ productCode, contentIds }),
  });
  if (!res.ok) throw new Error(res.message || 'Failed to save contents');
}

export function periodContentIds(period: ProductPeriod): Set<string> {
  const ids = new Set<string>();
  for (const c of period.contents || []) ids.add(c.id);
  for (const st of period.subtopics || []) {
    for (const c of st.contents || []) ids.add(c.id);
  }
  return ids;
}
