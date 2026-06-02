import { apiFetch } from '@/src/lib/api';

export type AdminCalendarEvent = {
  id: string;
  title: string;
  startDate: string;
  endDate?: string;
  eventType?: string;
  description?: string;
};

export type AdminClassRow = {
  id: string;
  name?: string;
  className?: string;
  classNumber?: string;
  section?: string;
  productCode?: string;
  studentCount?: number;
  teacher?: string;
  subject?: string;
};

export type AdminLearningPathRow = {
  _id: string;
  title?: string;
  type?: string;
  fileUrl?: string;
  classNumber?: string;
  productCode?: string;
  subject?: { name?: string } | string;
};

function currentMonthKey(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export async function fetchAdminCalendarEvents(month = currentMonthKey()): Promise<AdminCalendarEvent[]> {
  const res = await apiFetch<AdminCalendarEvent[]>(
    `/api/admin/calendar/events?month=${encodeURIComponent(month)}`,
  );
  const raw = res.data;
  if (Array.isArray(raw)) return raw;
  const nested = raw as { data?: AdminCalendarEvent[] };
  return Array.isArray(nested?.data) ? nested.data : [];
}

export function upcomingAdminEvents(events: AdminCalendarEvent[], limit = 8): AdminCalendarEvent[] {
  const now = Date.now();
  return events
    .filter((e) => {
      const t = new Date(e.startDate).getTime();
      return Number.isFinite(t) && t >= now - 86400000;
    })
    .sort((a, b) => new Date(a.startDate).getTime() - new Date(b.startDate).getTime())
    .slice(0, limit);
}

export function formatEventDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
    });
  } catch {
    return iso;
  }
}

export async function fetchAdminClasses(): Promise<AdminClassRow[]> {
  const res = await apiFetch<AdminClassRow[] | { classes?: AdminClassRow[] }>('/api/admin/classes');
  const raw = res.data;
  if (Array.isArray(raw)) return raw;
  if (raw && Array.isArray((raw as { classes?: AdminClassRow[] }).classes)) {
    return (raw as { classes: AdminClassRow[] }).classes;
  }
  return [];
}

export async function fetchAdminLearningPaths(): Promise<AdminLearningPathRow[]> {
  const res = await apiFetch<{ data?: AdminLearningPathRow[] }>('/api/admin/learning-paths/content');
  const body = res.data as { data?: AdminLearningPathRow[] };
  return res.ok && Array.isArray(body?.data) ? body.data : [];
}

export type AdminProductAssignment = {
  productCode: string;
  productName?: string;
  name?: string;
};

export async function fetchAdminProducts(): Promise<AdminProductAssignment[]> {
  const res = await apiFetch<{
    data?: {
      admin?: { productAssignments?: { productCode: string }[] };
      products?: { code: string; name?: string }[];
    };
  }>('/api/admin/products/workspace');
  const body = res.data as {
    data?: {
      admin?: { productAssignments?: { productCode: string }[] };
      products?: { code: string; name?: string }[];
    };
  };
  const data = body?.data;
  const nameByCode = new Map(
    (data?.products || []).map((p) => [p.code, p.name || p.code]),
  );
  const assignments = data?.admin?.productAssignments || [];
  if (!assignments.length) return [];
  return assignments.map((a) => ({
    productCode: a.productCode,
    productName: nameByCode.get(a.productCode) || a.productCode,
  }));
}

export function groupLearningPathsByProduct(
  items: AdminLearningPathRow[],
  products: AdminProductAssignment[],
): { code: string; label: string; items: AdminLearningPathRow[] }[] {
  const codes = new Set<string>();
  products.forEach((p) => codes.add(p.productCode));
  items.forEach((row) => {
    const c = String((row as { productCode?: string }).productCode || '').trim();
    if (c) codes.add(c);
  });
  const list = [...codes].filter(Boolean);
  if (!list.length) return [{ code: 'all', label: 'All content', items }];
  return list.map((code) => {
    const label = products.find((p) => p.productCode === code)?.productName || code;
    const filtered = items.filter(
      (row) => String((row as { productCode?: string }).productCode || '') === code,
    );
    return { code, label, items: filtered };
  });
}
