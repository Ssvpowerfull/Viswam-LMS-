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
  fileUrls?: string[];
  classNumber?: string;
  productCode?: string;
  contentChannel?: string;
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

export type AdminTeacherRow = {
  id: string;
  fullName?: string;
  email?: string;
  phone?: string;
  department?: string;
  qualifications?: string;
  isActive?: boolean;
};

export async function fetchAdminTeachers(): Promise<AdminTeacherRow[]> {
  const res = await apiFetch<AdminTeacherRow[] | { data?: AdminTeacherRow[] }>('/api/admin/teachers');
  const raw = res.data;
  const arr = Array.isArray(raw)
    ? raw
    : Array.isArray((raw as { data?: AdminTeacherRow[] })?.data)
      ? (raw as { data: AdminTeacherRow[] }).data
      : [];
  if (!res.ok) return [];
  return arr.map((t) => ({
    ...t,
    id: String(t.id || (t as { _id?: string })._id || ''),
  }));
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

export function filterLearningPathsToLicensedProducts(
  items: AdminLearningPathRow[],
  products: AdminProductAssignment[],
): AdminLearningPathRow[] {
  const licensed = new Set(products.map((p) => p.productCode).filter(Boolean));
  if (!licensed.size) return [];
  return items.filter((row) => {
    const code = String((row as { productCode?: string }).productCode || '').trim();
    return code && licensed.has(code);
  });
}

export function groupLearningPathsByProduct(
  items: AdminLearningPathRow[],
  products: AdminProductAssignment[],
): { code: string; label: string; items: AdminLearningPathRow[] }[] {
  const licensedItems = filterLearningPathsToLicensedProducts(items, products);
  const list = products.map((p) => p.productCode).filter(Boolean);
  if (!list.length) return [];
  return list
    .map((code) => {
      const label = products.find((p) => p.productCode === code)?.productName || code;
      const filtered = licensedItems.filter(
        (row) => String((row as { productCode?: string }).productCode || '') === code,
      );
      return { code, label, items: filtered };
    })
    .filter((group) => group.items.length > 0);
}
