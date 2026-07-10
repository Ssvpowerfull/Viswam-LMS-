import {
  adminProductsFromWorkspace,
  fetchAdminLearningPaths,
  fetchAdminProductWorkspace,
  filterLearningPathsToLicensedProducts,
  getCachedAdminLearningPaths,
  getCachedAdminProductWorkspace,
  groupLearningPathsByClass,
  hydrateAdminHomeFromScreenCache,
  hydrateAdminLearningPathsFromScreenCache,
  type AdminLearningPathRow,
  type AdminProductAssignment,
} from '@/src/lib/admin-api';
import { sortLearningPathContentRows } from '@/src/lib/catalog-order';
import {
  isLearningPathVideoContent,
  isOttVideoContent,
  normalizeLearningPathItem,
} from '@/src/lib/learning-path-content';
import { type OttAudience, type OttCatalogItem } from '@/src/lib/ott-api';
import { fetchChannelContent, type ChannelContent } from '@/src/lib/super-admin/content';
import { fetchProducts, type Product } from '@/src/lib/super-admin/products';
import {
  fetchTeacherDashboard,
  fetchTeacherLearningPaths,
  getCachedTeacherDashboard,
  getCachedTeacherLearningPaths,
  hydrateTeacherLearningPathsFromScreenCache,
  type TeacherLearningSubject,
} from '@/src/lib/teacher-api';
import {
  schoolHasAbacusProduct,
  withLmsAbacusProductAssignments,
} from '@/src/lib/school-abacus';
import { dedupeLicensedProductsByCatalog, matchPlatformProduct, productCodesMatchCatalog } from '@/src/lib/product-catalog';
import type { PathsAudience } from '@/src/lib/paths-navigation';
import { fetchStudentLearningPaths } from '@/src/lib/student';

/** Resolve product line from row or populated subject (legacy rows often omit productCode). */
export function resolvePathRowProductCode(row: {
  productCode?: string;
  subject?: { productCode?: string; name?: string; classNumber?: string; _id?: string } | string;
}): string {
  const direct = String(row.productCode || '').trim();
  if (direct) return direct;
  const sub = row.subject;
  if (sub && typeof sub === 'object') {
    const fromSubject = String(sub.productCode || '').trim();
    if (fromSubject) return fromSubject;
  }
  return '';
}

function mapChannelRow(row: ChannelContent): AdminLearningPathRow {
  const subject =
    row.subject && typeof row.subject === 'object'
      ? row.subject
      : row.subject
        ? { name: String(row.subject) }
        : undefined;
  const extra = row as ChannelContent & { catalogOrder?: number; createdAt?: string };
  const productCode = resolvePathRowProductCode(row) || row.productCode;
  const classNumber =
    row.classNumber ||
    (subject && typeof subject === 'object' ? subject.classNumber : undefined);
  return {
    _id: String(row._id),
    title: row.title,
    type: row.type,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    classNumber,
    productCode,
    contentChannel: row.contentChannel,
    catalogOrder: extra.catalogOrder,
    createdAt: extra.createdAt,
    topic: row.topic,
    pathTopicFolderId: row.pathTopicFolderId ? String(row.pathTopicFolderId) : undefined,
    subject,
  };
}

function flattenTeacherSubjects(subjects: TeacherLearningSubject[]): AdminLearningPathRow[] {
  const rows: AdminLearningPathRow[] = [];
  for (const subject of subjects) {
    for (const row of subject.vishwamEduContent || []) {
      rows.push({
        _id: String(row._id),
        title: row.title,
        type: row.type || row.contentType,
        fileUrl: row.fileUrl,
        fileUrls: row.fileUrls,
        classNumber: row.classNumber || subject.classNumber,
        productCode: row.productCode || subject.productCode,
        contentChannel: row.contentChannel,
        catalogOrder: (row as { catalogOrder?: number }).catalogOrder,
        createdAt: (row as { createdAt?: string }).createdAt,
        chapter: (row as { chapter?: string }).chapter,
        module: (row as { module?: string }).module,
        topic: (row as { topic?: string }).topic,
        pathTopicFolderId: (row as { pathTopicFolderId?: string }).pathTopicFolderId
          ? String((row as { pathTopicFolderId?: string }).pathTopicFolderId)
          : undefined,
        subject: { name: subject.name },
      });
    }
  }
  return sortLearningPathContentRows(rows);
}

function studentProductsFromRows(items: AdminLearningPathRow[]): AdminProductAssignment[] {
  const codes = new Map<string, string>();
  for (const row of items) {
    const code = resolvePathRowProductCode(row);
    if (!code) continue;
    if (!codes.has(code)) {
      const label = matchPlatformProduct(code)?.name || code;
      codes.set(code, label);
    }
  }
  return [...codes.entries()].map(([productCode, productName]) => ({ productCode, productName }));
}

function licensedForMyPrograms(
  products: AdminProductAssignment[],
  includeAbacus?: boolean,
): AdminProductAssignment[] {
  const include =
    includeAbacus ??
    schoolHasAbacusProduct(products.map((p) => p.productCode));
  return withLmsAbacusProductAssignments(products, include);
}

function buildTeacherCatalogFromSubjects(
  dashboard: Awaited<ReturnType<typeof fetchTeacherDashboard>>,
  subjects: TeacherLearningSubject[],
  includeAbacus?: boolean,
): { products: AdminProductAssignment[]; items: AdminLearningPathRow[] } {
  const prods = dedupeLicensedProductsByCatalog(
    licensedForMyPrograms(
      dashboard?.productScope?.products?.map((p) => ({
        productCode: p.productCode,
        productName: p.productName,
      })) ?? [],
      includeAbacus,
    ),
  );
  const items = flattenTeacherSubjects(subjects);
  const licensed = prods.length
    ? items.filter((row) => {
        const rowCode = resolvePathRowProductCode(row);
        if (!rowCode) return false;
        const subjectName =
          typeof row.subject === 'object' ? row.subject?.name : undefined;
        return prods.some((p) =>
          productCodesMatchCatalog(p.productCode, rowCode, subjectName),
        );
      })
    : items;
  return { products: prods, items: licensed };
}

/** Restore warm catalog from memory or persisted screen cache. */
export async function hydrateStreamingLearningPathCatalog(audience: PathsAudience): Promise<void> {
  if (audience === 'admin') {
    await Promise.all([hydrateAdminHomeFromScreenCache(), hydrateAdminLearningPathsFromScreenCache()]);
    return;
  }
  if (audience === 'teacher') {
    await hydrateTeacherLearningPathsFromScreenCache();
  }
}

/** Instant catalog from warm cache (no network). */
export function peekStreamingLearningPathCatalog(audience: PathsAudience): {
  products: AdminProductAssignment[];
  items: AdminLearningPathRow[];
} | null {
  if (audience === 'teacher') {
    const dashboard = getCachedTeacherDashboard();
    const subjects = getCachedTeacherLearningPaths();
    if (dashboard === undefined && subjects === undefined) return null;
    return buildTeacherCatalogFromSubjects(dashboard ?? null, subjects ?? []);
  }

  if (audience === 'admin') {
    const workspace = getCachedAdminProductWorkspace();
    const paths = getCachedAdminLearningPaths();
    if (workspace === undefined && paths === undefined) return null;
    const prods = adminProductsFromWorkspace(workspace ?? null);
    return {
      products: prods,
      items: paths ? filterLearningPathsToLicensedProducts(paths, prods) : [],
    };
  }

  if (audience === 'student') {
    return null;
  }

  return null;
}

/** Licensed product list only — fast path for My Programs tiles. */
export async function fetchStreamingLearningPathProducts(
  audience: PathsAudience,
  includeAbacus?: boolean,
): Promise<AdminProductAssignment[]> {
  if (audience === 'admin') {
    const workspace = await fetchAdminProductWorkspace();
    return adminProductsFromWorkspace(workspace, includeAbacus);
  }
  if (audience === 'teacher') {
    const dashboard = await fetchTeacherDashboard();
    return licensedForMyPrograms(
      dashboard?.productScope?.products?.map((p) => ({
        productCode: p.productCode,
        productName: p.productName,
      })) ?? [],
      includeAbacus,
    );
  }
  if (audience === 'student') {
    const items = await fetchStudentLearningPaths();
    return licensedForMyPrograms(studentProductsFromRows(items), includeAbacus);
  }
  const products: Product[] = await fetchProducts();
  const prods = products.map((p) => ({ productCode: p.code, productName: p.name }));
  return licensedForMyPrograms(prods, includeAbacus);
}

export async function loadStreamingLearningPathCatalog(
  audience: PathsAudience,
  opts?: { refresh?: boolean; includeAbacus?: boolean },
): Promise<{
  products: AdminProductAssignment[];
  items: AdminLearningPathRow[];
}> {
  if (audience === 'admin') {
    const workspace = await fetchAdminProductWorkspace(opts);
    const prods = adminProductsFromWorkspace(workspace, opts?.includeAbacus);
    const paths = await fetchAdminLearningPaths(opts);
    return {
      products: prods,
      items: filterLearningPathsToLicensedProducts(paths, prods),
    };
  }

  if (audience === 'teacher') {
    const [dashboard, subjects] = await Promise.all([
      fetchTeacherDashboard(opts),
      fetchTeacherLearningPaths(undefined, opts),
    ]);
    return buildTeacherCatalogFromSubjects(dashboard, subjects, opts?.includeAbacus);
  }

  if (audience === 'student') {
    const items = await fetchStudentLearningPaths();
    const prods = licensedForMyPrograms(studentProductsFromRows(items), opts?.includeAbacus);
    return { products: prods, items };
  }

  const products: Product[] = await fetchProducts();
  const prods = licensedForMyPrograms(
    products.map((p) => ({ productCode: p.code, productName: p.name })),
    opts?.includeAbacus,
  );
  const [learningPathRows, ottRows] = await Promise.all([
    fetchChannelContent('learning_path'),
    fetchChannelContent('ott'),
  ]);
  const merged = sortLearningPathContentRows([
    ...learningPathRows.map(mapChannelRow),
    ...ottRows.map(mapChannelRow),
  ]);
  return { products: prods, items: merged };
}

function rowIsPlayableVideo(row: AdminLearningPathRow): boolean {
  const item = normalizeLearningPathItem({
    _id: row._id,
    title: row.title,
    type: row.type,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    contentChannel: row.contentChannel,
  });
  return isOttVideoContent(item) || isLearningPathVideoContent(item);
}

function rowToRecentVideo(row: AdminLearningPathRow): OttCatalogItem {
  const subject = row.subject;
  const subjectName =
    subject && typeof subject === 'object'
      ? String(subject.name || '').trim() || undefined
      : typeof subject === 'string'
        ? subject
        : undefined;
  return {
    _id: String(row._id),
    title: row.title,
    fileUrl: row.fileUrl,
    classNumber: row.classNumber,
    productCode: resolvePathRowProductCode(row),
    createdAt: row.createdAt,
    subjectName,
  };
}

/** Build recent-video rail from already-loaded learning path rows (avoids duplicate API calls). */
export function recentVideosFromLearningPathRows(items: AdminLearningPathRow[]): OttCatalogItem[] {
  return items
    .filter(rowIsPlayableVideo)
    .slice()
    .sort((a, b) => {
      const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
      const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
      return tb - ta;
    })
    .slice(0, 12)
    .map(rowToRecentVideo);
}

/** Recent dashboard videos — same licensed catalog as My Classes so deep links resolve. */
export async function fetchRecentPathVideos(audience: OttAudience | 'super-admin'): Promise<OttCatalogItem[]> {
  if (audience === 'super-admin') {
    const ottRows = await fetchChannelContent('ott');
    return sortLearningPathContentRows(ottRows.map(mapChannelRow))
      .slice()
      .sort((a, b) => {
        const ta = a.createdAt ? new Date(a.createdAt).getTime() : 0;
        const tb = b.createdAt ? new Date(b.createdAt).getTime() : 0;
        return tb - ta;
      })
      .slice(0, 12)
      .map((row) => ({
        _id: row._id,
        title: row.title,
        classNumber: row.classNumber,
        productCode: row.productCode,
        createdAt: row.createdAt,
      }));
  }

  const catalog = await loadStreamingLearningPathCatalog(audience);
  return recentVideosFromLearningPathRows(catalog.items);
}

export function findTopicKeyForRow(
  row: AdminLearningPathRow,
  productItems: AdminLearningPathRow[],
): string | null {
  const groups = groupLearningPathsByClass(productItems);
  const id = String(row._id);
  const match = groups.find((g) => g.items.some((item) => String(item._id) === id));
  return match?.key ?? null;
}
