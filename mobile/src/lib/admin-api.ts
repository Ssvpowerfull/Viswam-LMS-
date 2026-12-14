import { loadFailed } from '@/src/lib/http-error';
import { apiFetch, unwrapApiRows } from '@/src/lib/api';
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import { sortLearningPathContentRows, extractPeriodNumber, sortLicensedProductsByCatalogOrder, sortProductsByCatalogOrder } from '@/src/lib/catalog-order';
import { dedupeLicensedProductsByCatalog, matchPlatformProduct, productCodesMatchCatalog } from '@/src/lib/product-catalog';
import { withLmsAbacusProductAssignments, schoolHasAbacusProduct } from '@/src/lib/school-abacus';
import { clearScreenCache, readScreenCache, writeScreenCache } from '@/src/lib/screen-cache';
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
  downloadUrl?: string;
  streamVideoId?: string;
  subtitleUrl?: string | null;
  subtitleLanguage?: string | null;
  classNumber?: string;
  productCode?: string;
  contentChannel?: string;
  catalogOrder?: number;
  createdAt?: string;
  chapter?: string;
  module?: string;
  topic?: string;
  abacusCategory?: string;
  abacusLevel?: string;
  pathTopicFolderId?: string;
  subject?: { _id?: string; name?: string; classNumber?: string; productCode?: string } | string;
};

function adminPathRowProductCode(row: AdminLearningPathRow): string {
  const direct = String(row.productCode || '').trim();
  if (direct) return direct;
  const sub = row.subject;
  if (sub && typeof sub === 'object') {
    const fromSubject = String(sub.productCode || '').trim();
    if (fromSubject) return fromSubject;
  }
  return '';
}

export type LearningPathSegmentGrouping = 'chapter' | 'unit';

/** EEL uses units; other products use chapters. */
export function learningPathSegmentGrouping(
  productCode?: string,
  productName?: string,
): LearningPathSegmentGrouping {
  const hay = `${productCode || ''} ${productName || ''}`.toLowerCase();
  if (/\beel\b/.test(hay) || hay.includes('experiential english') || hay.includes('english learning')) {
    return 'unit';
  }
  return 'chapter';
}

/** First chapter index from "Chapter 1", "Chapter-1(1.3 & 1.4)", etc. */
function extractChapterNumber(value: string): string {
  const t = String(value || '').trim();
  if (!t) return '';
  const match = t.match(/Chapter[\s-]*(\d+)/i);
  if (match?.[1]) return match[1];
  if (/^\d{1,2}$/.test(t)) return t;
  return '';
}

/** First unit index from "Unit 1", "Unit-1", etc. */
function extractUnitNumber(value: string): string {
  const t = String(value || '').trim();
  if (!t) return '';
  const match = t.match(/Unit[\s-]*(\d+)/i);
  if (match?.[1]) return match[1];
  if (/^\d{1,2}$/.test(t)) return t;
  return '';
}

/** True when super-admin set an explicit chapter/unit name on the content row. */
export function learningPathHasExplicitChapter(row: AdminLearningPathRow): boolean {
  return Boolean(String(row.chapter || '').trim());
}

function inferSegmentKeyFromTitle(
  row: AdminLearningPathRow,
  grouping: LearningPathSegmentGrouping,
): string {
  const title = String(row.title || '').trim();
  if (!title || extractPeriodNumber(title) !== null) return '';

  if (grouping === 'unit') {
    return extractUnitNumber(title) || extractChapterNumber(title);
  }
  return extractChapterNumber(title);
}

/** Row belongs in a chapter/unit folder - explicit field or Chapter-N in title (Period titles stay direct). */
export function learningPathUsesChapterGrouping(
  row: AdminLearningPathRow,
  grouping: LearningPathSegmentGrouping = 'chapter',
): boolean {
  if (learningPathHasExplicitChapter(row)) return true;
  return Boolean(inferSegmentKeyFromTitle(row, grouping));
}

function chapterKeyFromField(fromField: string, grouping: LearningPathSegmentGrouping): string {
  if (grouping === 'unit') {
    const fromUnitField = extractUnitNumber(fromField);
    if (fromUnitField) return fromUnitField;
    const fromChapterField = extractChapterNumber(fromField);
    if (fromChapterField) return fromChapterField;
    return `custom::${fromField.toLowerCase()}`;
  }

  const fromChapterField = extractChapterNumber(fromField);
  if (fromChapterField) return fromChapterField;
  return `custom::${fromField.toLowerCase()}`;
}

/** Stable chapter/unit key - chapter field first, else Chapter-N / Unit-N in title. */
export function learningPathChapterKey(
  row: AdminLearningPathRow,
  grouping: LearningPathSegmentGrouping = 'chapter',
): string {
  const fromField = String(row.chapter || '').trim();
  if (fromField) return chapterKeyFromField(fromField, grouping);

  const fromTitle = inferSegmentKeyFromTitle(row, grouping);
  if (!fromTitle) return '';
  if (/^\d+$/.test(fromTitle)) return fromTitle;
  return `custom::${fromTitle.toLowerCase()}`;
}

/** Human label for chapter/unit groups. */
export function learningPathChapterLabel(
  row: AdminLearningPathRow,
  grouping: LearningPathSegmentGrouping = 'chapter',
): string {
  const fromField = String(row.chapter || '').trim();
  if (fromField) {
    if (grouping === 'unit') {
      const unitNumber = extractUnitNumber(fromField) || extractChapterNumber(fromField);
      if (unitNumber) return `Unit ${unitNumber}`;
      if (/^unit/i.test(fromField)) return fromField;
      return fromField;
    }

    const chapterNumber = extractChapterNumber(fromField);
    if (chapterNumber) return `Chapter ${chapterNumber}`;
    if (/^chapter/i.test(fromField)) return fromField;
    return fromField;
  }

  const title = String(row.title || '').trim();
  if (!title || extractPeriodNumber(title) !== null) return '';

  if (grouping === 'unit') {
    const unitNumber = extractUnitNumber(title) || extractChapterNumber(title);
    if (unitNumber) return `Unit ${unitNumber}`;
  } else {
    const chapterNumber = extractChapterNumber(title);
    if (chapterNumber) return `Chapter ${chapterNumber}`;
  }
  return '';
}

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
  // a failed read must not show as an empty roster (HUI-087)
  if (!res.ok) throw loadFailed(res, 'classes');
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
  username?: string;
  email?: string;
  phone?: string;
  department?: string;
  productsLabel?: string;
  productNames?: string[];
  productAssignments?: {
    productCode: string;
    classLicenses?: { classNumber: string; subjects?: string[] }[];
  }[];
  assignedClassIds?: string[];
  subjects?: { name?: string }[];
  qualifications?: string;
  isActive?: boolean;
};

export type TeacherProductSummary = {
  productCode: string;
  productName: string;
  classCount: number;
  classLabels: string[];
};

export function summarizeTeacherAssignments(
  teacher: AdminTeacherRow,
  productCatalog?: { code?: string; name?: string; structureType?: string }[],
): { products: TeacherProductSummary[]; totalClasses: number; productsLabel: string } {
  const products: TeacherProductSummary[] = (teacher.productAssignments || []).map((assignment) => {
    const code = normProductCode(assignment.productCode);
    const prod = productCatalog?.find((p) => normProductCode(p.code) === code);
    const isLevel = prod?.structureType === 'level_based';
    const classNumbers = (assignment.classLicenses || [])
      .map((lic) => String(lic.classNumber || '').trim())
      .filter(Boolean);
    return {
      productCode: code,
      productName: prod?.name || code,
      classCount: classNumbers.length,
      classLabels: classNumbers.map((n) => (isLevel ? `Level ${n}` : `Class ${n}`)),
    };
  });

  const assignmentClassCount = products.reduce((sum, row) => sum + row.classCount, 0);
  const legacyClassCount = teacher.assignedClassIds?.length ?? 0;
  const totalClasses = assignmentClassCount || legacyClassCount;

  return {
    products,
    totalClasses,
    productsLabel: teacherProductsLabelFromRow(teacher, productCatalog),
  };
}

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
  if (!res.ok) throw loadFailed(res, 'teachers');
  return arr.map((t) => ({
    ...t,
    id: String(t.id || (t as { _id?: string })._id || ''),
  }));
}

const ADMIN_CONTENT_CACHE_TTL_MS = 90_000;
const ADMIN_HOME_SCREEN_CACHE_KEY = 'admin-home';
const ADMIN_LEARNING_PATHS_SCREEN_CACHE_KEY = 'admin-learning-paths';

type AdminCacheEntry<T> = { at: number; data: T };

type AdminHomeScreenCache = {
  workspace: AdminProductWorkspace | null;
  stats: {
    totalStudents?: number;
    totalTeachers?: number;
    totalClasses?: number;
  };
};

let adminLearningPathsCache: AdminCacheEntry<AdminLearningPathRow[]> | null = null;
let adminProductWorkspaceCache: AdminCacheEntry<AdminProductWorkspace | null> | null = null;
let adminWorkspaceInflight: Promise<AdminProductWorkspace | null> | null = null;
let adminLearningPathsInflight: Promise<AdminLearningPathRow[]> | null = null;

export async function invalidateAdminContentCache(): Promise<void> {
  adminLearningPathsCache = null;
  adminProductWorkspaceCache = null;
  adminWorkspaceInflight = null;
  adminLearningPathsInflight = null;
  await Promise.all([
    clearScreenCache(ADMIN_HOME_SCREEN_CACHE_KEY),
    clearScreenCache(ADMIN_LEARNING_PATHS_SCREEN_CACHE_KEY),
  ]);
}

function seedAdminLearningPathsCache(data: AdminLearningPathRow[]): void {
  adminLearningPathsCache = { at: Date.now(), data };
}

function seedAdminProductWorkspaceCache(data: AdminProductWorkspace | null): void {
  adminProductWorkspaceCache = { at: Date.now(), data };
}

export async function hydrateAdminHomeFromScreenCache(): Promise<AdminHomeScreenCache | null> {
  const persisted = await readScreenCache<AdminHomeScreenCache>(ADMIN_HOME_SCREEN_CACHE_KEY);
  if (!persisted?.workspace) return null;
  seedAdminProductWorkspaceCache(persisted.workspace);
  return persisted;
}

export async function persistAdminHomeScreenCache(payload: AdminHomeScreenCache): Promise<void> {
  await writeScreenCache(ADMIN_HOME_SCREEN_CACHE_KEY, payload);
}

export async function hydrateAdminLearningPathsFromScreenCache(): Promise<AdminLearningPathRow[] | null> {
  const persisted = await readScreenCache<AdminLearningPathRow[]>(ADMIN_LEARNING_PATHS_SCREEN_CACHE_KEY);
  if (!persisted?.length) return null;
  seedAdminLearningPathsCache(persisted);
  return persisted;
}

export function getCachedAdminLearningPaths(): AdminLearningPathRow[] | undefined {
  const hit = adminLearningPathsCache;
  if (hit && Date.now() - hit.at < ADMIN_CONTENT_CACHE_TTL_MS) return hit.data;
  return undefined;
}

export async function fetchAdminLearningPaths(opts?: { refresh?: boolean }): Promise<AdminLearningPathRow[]> {
  if (!opts?.refresh) {
    const cached = getCachedAdminLearningPaths();
    if (cached !== undefined) return cached;
    if (adminLearningPathsInflight) return adminLearningPathsInflight;
  }

  const run = async () => {
    // Read path - provisioning belongs in license/setup flows, not every My Programs open.
    const res = await apiFetch('/api/admin/learning-paths/content');
    const rows = res.ok ? unwrapApiRows<AdminLearningPathRow>(res.data) : [];
    const data = sortLearningPathContentRows(
      rows.map((row) => ({
        ...row,
        pathTopicFolderId: normalizePathTopicFolderId(row.pathTopicFolderId),
      })),
    );
    seedAdminLearningPathsCache(data);
    if (data.length) void writeScreenCache(ADMIN_LEARNING_PATHS_SCREEN_CACHE_KEY, data);
    return data;
  };

  if (opts?.refresh) return run();

  const promise = run().finally(() => {
    adminLearningPathsInflight = null;
  });
  adminLearningPathsInflight = promise;
  return promise;
}

export type AdminProductAssignment = {
  productCode: string;
  productName?: string;
  name?: string;
  classesFrom?: string;
  classesTo?: string;
  posterUrl?: string;
  updatedAt?: string;
  sortOrder?: number;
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
  products?: { code: string; name?: string; structureType?: 'class_based' | 'level_based'; posterUrl?: string; updatedAt?: string; sortOrder?: number }[];
  /** Live active products - used to filter 21st Century Skills. */
  catalogProducts?: {
    productCode: string;
    productName: string;
    structureType?: string;
    productGroup?: string;
    openAccess?: boolean;
    posterUrl?: string;
    updatedAt?: string;
    sortOrder?: number;
  }[];
  classes?: {
    _id: string;
    classNumber: string;
    section?: string;
    name?: string;
    productCode?: string;
  }[];
};

function normProductCode(code?: string | null): string {
  return String(code || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

export function getCachedAdminProductWorkspace(): AdminProductWorkspace | null | undefined {
  const hit = adminProductWorkspaceCache;
  if (hit && Date.now() - hit.at < ADMIN_CONTENT_CACHE_TTL_MS) return hit.data;
  return undefined;
}

export async function fetchAdminProductWorkspace(opts?: { refresh?: boolean }): Promise<AdminProductWorkspace | null> {
  if (!opts?.refresh) {
    const hit = adminProductWorkspaceCache;
    if (hit && Date.now() - hit.at < ADMIN_CONTENT_CACHE_TTL_MS) return hit.data;
    if (adminWorkspaceInflight) return adminWorkspaceInflight;
  }

  const run = async () => {
    const res = await apiFetch<{ data?: AdminProductWorkspace }>('/api/admin/products/workspace');
    if (!res.ok) return null;
    const body = res.data as { data?: AdminProductWorkspace } | AdminProductWorkspace;
    const data =
      body && typeof body === 'object' && 'data' in body && body.data
        ? body.data
        : (body as AdminProductWorkspace) || null;
    seedAdminProductWorkspaceCache(data);
    return data;
  };

  if (opts?.refresh) return run();

  const promise = run().finally(() => {
    adminWorkspaceInflight = null;
  });
  adminWorkspaceInflight = promise;
  return promise;
}

/** Licensed products/classes/subjects for school admin - same shape as teacher scope filters. */
function findWorkspaceProduct(
  workspace: AdminProductWorkspace | null,
  assignmentCode?: string,
): NonNullable<AdminProductWorkspace['products']>[number] | undefined {
  const catalog = workspace?.products || [];
  const normalized = normProductCode(assignmentCode);
  const exact = catalog.find((p) => normProductCode(p.code) === normalized);
  if (exact) return exact;
  const hit = matchPlatformProduct(assignmentCode);
  if (!hit) return undefined;
  return catalog.find((p) => matchPlatformProduct(p.code, p.name)?.key === hit.key);
}

export function buildSchoolAdminProductScope(
  workspace: AdminProductWorkspace | null,
): TeacherProductScope | null {
  if (!workspace) return null;

  const assignments = workspace.admin?.productAssignments || [];
  // Even with zero licenses, keep catalogProducts so “21st Century Skills” can show locked tiles.
  if (!assignments.length) {
    return {
      teacherId: 'school-admin',
      products: [],
      catalogProducts: workspace.catalogProducts,
    };
  }

  const products = sortLicensedProductsByCatalogOrder(
    dedupeLicensedProductsByCatalog(
      assignments.map((a) => {
    const prod = findWorkspaceProduct(workspace, a.productCode);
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

    const posterRaw = String(prod?.posterUrl || (a as { posterUrl?: string }).posterUrl || '').trim();
    const updatedAt = prod?.updatedAt || (a as { productUpdatedAt?: string }).productUpdatedAt;

    return {
      productCode: a.productCode,
      productName: prod?.name || matchPlatformProduct(a.productCode)?.name || a.productCode,
      structureType: isLevel ? 'level_based' : 'class_based',
      posterUrl: posterRaw || undefined,
      updatedAt,
      slots,
    } as TeacherProductScope['products'][number];
  }),
    ),
    workspace?.products,
  );

  return { teacherId: 'school-admin', products, catalogProducts: workspace?.catalogProducts };
}

export function adminProductsFromWorkspace(
  workspace: AdminProductWorkspace | null | undefined,
  includeAbacus?: boolean,
): AdminProductAssignment[] {
  const scope = buildSchoolAdminProductScope(workspace ?? null);
  const raw =
    scope?.products?.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
    })) ?? [];
  const include =
    includeAbacus ??
    schoolHasAbacusProduct(raw.map((p) => p.productCode));
  return dedupeLicensedProductsByCatalog(withLmsAbacusProductAssignments(raw, include));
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
  const licensed = dedupeLicensedProductsByCatalog(
    products.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
    })),
  );
  if (!licensed.length) return [];
  return sortLearningPathContentRows(
    items.filter((row) => {
      const rowCode = normProductCode(adminPathRowProductCode(row));
      if (!rowCode) return true;
      const subjectName =
        typeof row.subject === 'object' ? row.subject?.name : undefined;
      return licensed.some((p) =>
        productCodesMatchCatalog(p.productCode, rowCode, subjectName),
      );
    }),
  );
}

export function groupLearningPathsByProduct(
  items: AdminLearningPathRow[],
  products: AdminProductAssignment[],
  options?: { keepEmpty?: boolean },
): { code: string; label: string; items: AdminLearningPathRow[] }[] {
  const ordered = sortProductsByCatalogOrder(
    products.map((p) => ({
      ...p,
      code: p.productCode,
      name: p.productName,
    })),
  );
  const list = ordered.map((p) => p.productCode).filter(Boolean);
  if (!list.length) return [];
  return list
    .map((code) => {
      const label = ordered.find((p) => p.productCode === code)?.productName || code;
      const filtered = items.filter((row) => {
        const rowCode = adminPathRowProductCode(row);
        const subjectName =
          typeof row.subject === 'object' ? row.subject?.name : undefined;
        if (!rowCode) {
          if (ordered.length === 1) return code === ordered[0].productCode;
          const inferred = matchPlatformProduct(undefined, subjectName);
          if (inferred) {
            const groupCatalog = matchPlatformProduct(code);
            return groupCatalog?.key === inferred.key;
          }
          return false;
        }
        return productCodesMatchCatalog(code, rowCode, subjectName);
      });
      return { code, label, items: sortLearningPathContentRows(filtered) };
    })
    .filter((group) => options?.keepEmpty || group.items.length > 0);
}

export type LearningPathTopicGroup = {
  key: string;
  label: string;
  subtitle: string;
  items: AdminLearningPathRow[];
};

/** Group product content by subject (and class when present) for topic drill-down. */
export function groupLearningPathsByTopic(items: AdminLearningPathRow[]): LearningPathTopicGroup[] {
  const map = new Map<string, AdminLearningPathRow[]>();
  for (const row of items) {
    const folderId = String(row.pathTopicFolderId || '').trim();
    if (folderId) {
      const list = map.get(`folder::${folderId}`) || [];
      list.push(row);
      map.set(`folder::${folderId}`, list);
      continue;
    }
    const subject = adminLearningPathSubjectName(row) || 'General';
    const classNum = String(row.classNumber || '').trim();
    const key = classNum ? `${classNum}::${subject.toLowerCase()}` : subject.toLowerCase();
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  return [...map.entries()]
    .map(([key, topicItems]) => {
      const sample = topicItems[0];
      const folderId = String(sample?.pathTopicFolderId || '').trim();
      if (folderId) {
        const folderName = String(sample?.topic || '').trim() || 'Folder';
        const countLabel = `${topicItems.length} item${topicItems.length === 1 ? '' : 's'}`;
        return {
          key,
          label: folderName,
          subtitle: countLabel,
          items: sortLearningPathContentRows(topicItems),
        };
      }
      const subject = adminLearningPathSubjectName(sample) || 'General';
      const classNum = String(sample.classNumber || '').trim();
      const countLabel = `${topicItems.length} item${topicItems.length === 1 ? '' : 's'}`;
      return {
        key,
        label: subject,
        subtitle: classNum ? `Class ${classNum} · ${countLabel}` : countLabel,
        items: sortLearningPathContentRows(topicItems),
      };
    })
    .sort((a, b) => {
      const folderA = String(a.items[0]?.pathTopicFolderId || '');
      const folderB = String(b.items[0]?.pathTopicFolderId || '');
      if (folderA && folderB) return a.label.localeCompare(b.label, undefined, { numeric: true });
      const classA = String(a.items[0]?.classNumber || '');
      const classB = String(b.items[0]?.classNumber || '');
      const na = parseInt(classA, 10);
      const nb = parseInt(classB, 10);
      if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
      return a.label.localeCompare(b.label, undefined, { numeric: true });
    });
}

export type PathTopicFolderRef = {
  _id: string;
  productCode?: string;
  name: string;
  sortOrder?: number;
};

export function groupLearningPathsByPathFolder(
  items: AdminLearningPathRow[],
  folders: PathTopicFolderRef[],
): LearningPathTopicGroup[] {
  const byFolder = new Map<string, AdminLearningPathRow[]>();
  const legacy: AdminLearningPathRow[] = [];

  for (const row of items) {
    const folderId = String(row.pathTopicFolderId || '').trim();
    if (folderId) {
      const list = byFolder.get(folderId) || [];
      list.push(row);
      byFolder.set(folderId, list);
    } else {
      legacy.push(row);
    }
  }

  const sortedFolders = [...folders].sort((a, b) => {
    const oa = typeof a.sortOrder === 'number' ? a.sortOrder : 0;
    const ob = typeof b.sortOrder === 'number' ? b.sortOrder : 0;
    if (oa !== ob) return oa - ob;
    return a.name.localeCompare(b.name, undefined, { numeric: true });
  });

  const result: LearningPathTopicGroup[] = sortedFolders.map((folder) => {
    const topicItems = byFolder.get(String(folder._id)) || [];
    const countLabel = `${topicItems.length} item${topicItems.length === 1 ? '' : 's'}`;
    return {
      key: `folder::${folder._id}`,
      label: folder.name,
      subtitle: countLabel,
      items: sortLearningPathContentRows(topicItems),
    };
  });

  if (legacy.length) {
    result.push(...groupLearningPathsByTopic(legacy));
  }

  return result;
}

/** Group product content by class (Class 1, Class 2 …) for class-wise drill-down. */
export function groupLearningPathsByClass(items: AdminLearningPathRow[]): LearningPathTopicGroup[] {
  const map = new Map<string, AdminLearningPathRow[]>();
  for (const row of items) {
    const classNum = String(row.classNumber || '').trim();
    const key = classNum || 'general';
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  return Array.from(map.entries())
    .map(([key, classItems]) => {
      const classNum = String(classItems[0]?.classNumber || '').trim();
      const subjects = new Set(
        classItems.map((row) => adminLearningPathSubjectName(row) || 'General'),
      );
      const itemLabel = `${classItems.length} item${classItems.length === 1 ? '' : 's'}`;
      const subjectLabel = `${subjects.size} subject${subjects.size === 1 ? '' : 's'}`;
      const sorted = sortLearningPathContentRows(classItems);
      return {
        key,
        label: classNum ? `Class ${classNum}` : 'General',
        subtitle: `${subjectLabel} · ${itemLabel}`,
        items: sorted,
      };
    })
    .sort((a, b) => {
      const na = parseInt(String(a.items[0]?.classNumber || ''), 10);
      const nb = parseInt(String(b.items[0]?.classNumber || ''), 10);
      const ca = Number.isNaN(na) ? Number.MAX_SAFE_INTEGER : na;
      const cb = Number.isNaN(nb) ? Number.MAX_SAFE_INTEGER : nb;
      if (ca !== cb) return ca - cb;
      return a.label.localeCompare(b.label, undefined, { numeric: true });
    });
}

/** Group class content by subject. */
export function groupLearningPathsBySubject(items: AdminLearningPathRow[]): LearningPathTopicGroup[] {
  const map = new Map<string, AdminLearningPathRow[]>();
  for (const row of items) {
    const subject = adminLearningPathSubjectName(row) || 'General';
    const key = subject.toLowerCase();
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  return [...map.entries()]
    .map(([key, subjectItems]) => {
      const subject = adminLearningPathSubjectName(subjectItems[0]) || 'General';
      const chapterCount = new Set(
        subjectItems
          .map((row) => learningPathChapterKey(row))
          .filter(Boolean),
      ).size;
      const chapterLabel =
        chapterCount > 0
          ? `${chapterCount} chapter${chapterCount === 1 ? '' : 's'}`
          : `${subjectItems.length} item${subjectItems.length === 1 ? '' : 's'}`;
      return {
        key,
        label: subject,
        subtitle: `${chapterLabel} · ${subjectItems.length} item${subjectItems.length === 1 ? '' : 's'}`,
        items: sortLearningPathContentRows(subjectItems),
      };
    })
    .sort((a, b) => a.label.localeCompare(b.label, undefined, { numeric: true }));
}

function sortChapterGroups(groups: LearningPathTopicGroup[]): LearningPathTopicGroup[] {
  return [...groups].sort((a, b) => {
    const na = parseInt(a.key, 10);
    const nb = parseInt(b.key, 10);
    if (!Number.isNaN(na) && !Number.isNaN(nb) && na !== nb) return na - nb;
    const aCustom = a.key.startsWith('custom::');
    const bCustom = b.key.startsWith('custom::');
    if (!aCustom && bCustom) return -1;
    if (aCustom && !bCustom) return 1;
    return a.label.localeCompare(b.label, undefined, { numeric: true });
  });
}

/** Group subject content by explicit chapter/unit only (rows without chapter are excluded). */
export function groupLearningPathsByChapter(
  items: AdminLearningPathRow[],
  grouping: LearningPathSegmentGrouping = 'chapter',
): LearningPathTopicGroup[] {
  const map = new Map<string, AdminLearningPathRow[]>();
  for (const row of items) {
    if (!learningPathUsesChapterGrouping(row, grouping)) continue;
    const key = learningPathChapterKey(row, grouping);
    if (!key) continue;
    const list = map.get(key) || [];
    list.push(row);
    map.set(key, list);
  }

  const groups = [...map.entries()].map(([key, chapterItems]) => {
    const sample = chapterItems[0];
    return {
      key,
      label: learningPathChapterLabel(sample, grouping) || key,
      subtitle: `${chapterItems.length} item${chapterItems.length === 1 ? '' : 's'}`,
      items: sortLearningPathContentRows(chapterItems),
    };
  });

  return sortChapterGroups(groups);
}

/** Split subject items: no chapter → show directly; with chapter → chapter drill-down. */
export function splitSubjectContentByChapter(
  items: AdminLearningPathRow[],
  grouping: LearningPathSegmentGrouping = 'chapter',
): { directItems: AdminLearningPathRow[]; chapterGroups: LearningPathTopicGroup[] } {
  const directItems: AdminLearningPathRow[] = [];
  const chaptered: AdminLearningPathRow[] = [];
  for (const row of items) {
    if (learningPathUsesChapterGrouping(row, grouping)) chaptered.push(row);
    else directItems.push(row);
  }
  return {
    directItems: sortLearningPathContentRows(directItems),
    chapterGroups: groupLearningPathsByChapter(chaptered, grouping),
  };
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
