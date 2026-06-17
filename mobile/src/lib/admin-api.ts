import { apiFetch } from '@/src/lib/api';
import {
  normalizeTeacherProductCode,
  teacherClassOptionsFromScope,
  teacherPeriodMatchesFilters,
  teacherSubjectOptionsFromScope,
  type TeacherProductScope,
  type TeacherProductSlot,
} from '@/src/lib/teacher-api';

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
  productsLabel?: string;
  productNames?: string[];
  productAssignments?: { productCode: string; classLicenses?: { classNumber: string }[] }[];
  qualifications?: string;
  isActive?: boolean;
};

function teacherProductsLabelFromRow(
  teacher: AdminTeacherRow,
  catalog?: { code?: string; name?: string }[],
): string {
  if (teacher.productsLabel?.trim()) return teacher.productsLabel.trim();
  if (teacher.productNames?.length) return teacher.productNames.join(' · ');
  const codes = [
    ...new Set(
      (teacher.productAssignments || [])
        .map((row) => String(row.productCode || '').trim().toUpperCase())
        .filter(Boolean),
    ),
  ];
  if (codes.length && catalog?.length) {
    return codes
      .map((code) => {
        const hit = catalog.find(
          (p) => String(p.code || '').trim().toUpperCase() === code,
        );
        return hit?.name || code;
      })
      .join(' · ');
  }
  if (codes.length) return codes.join(' · ');
  return teacher.department?.trim() || '';
}

export { teacherProductsLabelFromRow as teacherProductsLabel };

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
  classesFrom?: string;
  classesTo?: string;
};

export type AdminWorkspaceAssignment = {
  productCode: string;
  classesFrom?: string;
  classesTo?: string;
  classLicenses?: { classNumber: string; subjects?: string[]; maxStrength?: number }[];
  currentCount?: number;
  totalMaxStrength?: number;
  maxStrengthPerClass?: number;
};

export type AdminProductWorkspace = {
  admin?: {
    productAssignments?: AdminWorkspaceAssignment[];
    productCodes?: string[];
  };
  products?: { code: string; name?: string; structureType?: 'class_based' | 'level_based' }[];
  classes?: {
    _id: string;
    classNumber: string;
    section?: string;
    name?: string;
    productCode?: string;
  }[];
};

function normProductCode(code?: string | null): string {
  return String(code || '').trim().toUpperCase();
}

export async function fetchAdminProductWorkspace(): Promise<AdminProductWorkspace | null> {
  const res = await apiFetch<{ data?: AdminProductWorkspace }>('/api/admin/products/workspace');
  if (!res.ok) return null;
  const body = res.data as { data?: AdminProductWorkspace } | AdminProductWorkspace;
  if (body && typeof body === 'object' && 'data' in body && body.data) {
    return body.data;
  }
  return (body as AdminProductWorkspace) || null;
}

/** Licensed products/classes/subjects for school admin — same shape as teacher scope filters. */
export function buildSchoolAdminProductScope(
  workspace: AdminProductWorkspace | null,
): TeacherProductScope | null {
  const assignments = workspace?.admin?.productAssignments || [];
  if (!assignments.length) return null;

  const products = assignments.map((a) => {
    const prod = (workspace?.products || []).find(
      (p) => normProductCode(p.code) === normProductCode(a.productCode),
    );
    const isLevel = prod?.structureType === 'level_based';
    const slots: TeacherProductSlot[] = [];

    if (Array.isArray(a.classLicenses) && a.classLicenses.length) {
      for (const lic of a.classLicenses) {
        slots.push({
          classNumber: String(lic.classNumber),
          label: isLevel ? `Level ${lic.classNumber}` : `Class ${lic.classNumber}`,
          subjects: lic.subjects || [],
          tag: isLevel ? 'categories' : 'subjects',
        });
      }
    } else {
      const from = parseInt(String(a.classesFrom || ''), 10);
      const to = parseInt(String(a.classesTo || ''), 10);
      if (Number.isFinite(from) && Number.isFinite(to)) {
        for (let n = Math.min(from, to); n <= Math.max(from, to); n++) {
          slots.push({
            classNumber: String(n),
            label: isLevel ? `Level ${n}` : `Class ${n}`,
            subjects: [],
            tag: isLevel ? 'categories' : 'subjects',
          });
        }
      }
    }

    return {
      productCode: a.productCode,
      productName: prod?.name || a.productCode,
      structureType: isLevel ? 'level_based' : 'class_based',
      slots,
    } as TeacherProductScope['products'][number];
  });

  return { teacherId: 'school-admin', products };
}

export async function fetchAdminProducts(): Promise<AdminProductAssignment[]> {
  const workspace = await fetchAdminProductWorkspace();
  const nameByCode = new Map(
    (workspace?.products || []).map((p) => [p.code, p.name || p.code]),
  );
  const assignments = workspace?.admin?.productAssignments || [];
  if (!assignments.length) return [];
  return assignments.map((a) => ({
    productCode: a.productCode,
    productName: nameByCode.get(a.productCode) || a.productCode,
    classesFrom: a.classesFrom,
    classesTo: a.classesTo,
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

function plainSubjectName(name: string): string {
  return String(name || '')
    .replace(/\s*\([^)]*\)\s*/g, '')
    .trim();
}

export function adminLearningPathSubjectName(row: AdminLearningPathRow): string {
  if (typeof row.subject === 'object' && row.subject?.name) return plainSubjectName(row.subject.name);
  if (typeof row.subject === 'string') return plainSubjectName(row.subject);
  return '';
}

export function adminLearningPathMatchesFilters(
  row: AdminLearningPathRow,
  productFilter: string,
  classFilter: string,
  subjectFilter: string,
): boolean {
  if (productFilter !== 'all') {
    const code = normalizeTeacherProductCode(row.productCode);
    if (code !== normalizeTeacherProductCode(productFilter)) return false;
  }
  if (classFilter !== 'all') {
    if (String(row.classNumber || '').trim() !== classFilter) return false;
  }
  if (subjectFilter !== 'all') {
    const name = adminLearningPathSubjectName(row);
    if (name.toLowerCase() !== subjectFilter.toLowerCase()) return false;
  }
  return true;
}

export {
  teacherClassOptionsFromScope,
  teacherPeriodMatchesFilters,
  teacherSubjectOptionsFromScope,
};
