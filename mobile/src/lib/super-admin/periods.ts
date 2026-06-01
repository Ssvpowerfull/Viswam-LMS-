import { saFetch } from './fetch';

export type PeriodContentItem = {
  id: string;
  title: string;
  type?: string;
  contentChannel?: string;
  subjectName?: string;
  classNumber?: string;
};

export type ProductPeriod = {
  id: string;
  productCode: string;
  label: string;
  sortOrder: number;
  description?: string;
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
  return res.ok && Array.isArray(res.data) ? res.data : [];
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
