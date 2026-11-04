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
import { normalizePathTopicFolderId } from '@/src/lib/path-folder-id';
import { sortLearningPathContentRows, sortLicensedProductsByCatalogOrder } from '@/src/lib/catalog-order';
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
import { dedupeLicensedProductsByCatalog } from '@/src/lib/product-catalog';
import type { PathsAudience } from '@/src/lib/paths-navigation';
import {
  fetchStudentLearningPathRows,
  fetchStudentLearningPathsChannelFallback,
  fetchDashboardBootstrap,
  getCachedDashboardBootstrap,
  getCachedStudentLearningPaths,
} from '@/src/lib/student';
import { filterLearningPathsToLicensedScope } from '@/src/lib/licensed-class-scope';
import { buildStudentProductScope, assignedProductsFromScope } from '@/src/lib/paths-browse-scope';
import { buildSchoolAdminProductScope } from '@/src/lib/admin-api';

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
    abacusCategory: (row as { abacusCategory?: string }).abacusCategory,
    abacusLevel: (row as { abacusLevel?: string }).abacusLevel,
    pathTopicFolderId: normalizePathTopicFolderId(row.pathTopicFolderId),
    subject,
  };
}

export function flattenTeacherLearningPathRows(
  data: TeacherLearningSubject[] | AdminLearningPathRow[],
): AdminLearningPathRow[] {
  if (!data.length) return [];

  const first = data[0] as Record<string, unknown>;
  const isFlatRow =
    first &&
    !Array.isArray(first.vishwamEduContent) &&
    Boolean(first._id || first.id);

  if (isFlatRow) {
    return sortLearningPathContentRows(
      (data as AdminLearningPathRow[]).map((row) => ({
        _id: String(row._id),
        title: row.title,
        type: row.type,
        fileUrl: row.fileUrl,
        fileUrls: row.fileUrls,
        classNumber: row.classNumber,
        productCode: row.productCode,
        contentChannel: row.contentChannel,
        catalogOrder: row.catalogOrder,
        createdAt: row.createdAt,
        chapter: row.chapter,
        module: row.module,
        topic: row.topic,
        abacusCategory: row.abacusCategory,
        abacusLevel: row.abacusLevel,
        pathTopicFolderId: normalizePathTopicFolderId(row.pathTopicFolderId),
        subject:
          row.subject && typeof row.subject === 'object'
            ? row.subject
            : row.subject
              ? { name: String(row.subject) }
              : undefined,
      })),
    );
  }

  const rows: AdminLearningPathRow[] = [];
  for (const subject of data as TeacherLearningSubject[]) {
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
        abacusCategory: (row as { abacusCategory?: string }).abacusCategory,
        abacusLevel: (row as { abacusLevel?: string }).abacusLevel,
        pathTopicFolderId: normalizePathTopicFolderId(
          (row as { pathTopicFolderId?: string }).pathTopicFolderId,
        ),
        subject: { name: subject.name },
      });
    }
  }
  return sortLearningPathContentRows(rows);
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

function studentProductsFromBootstrap(
  bootstrap: Awaited<ReturnType<typeof fetchDashboardBootstrap>>,
  includeAbacus?: boolean,
): AdminProductAssignment[] {
  const raw = (bootstrap?.productScope?.products || []).map((p) => ({
    productCode: p.productCode,
    productName: p.productName,
    sortOrder: p.sortOrder,
    posterUrl: p.posterUrl,
    updatedAt: p.updatedAt,
  }));
  return dedupeLicensedProductsByCatalog(licensedForMyPrograms(raw, includeAbacus));
}

/** Merge workspace catalog metadata into licensed product tiles (desktop parity). */
function toBrowseProductAssignments(
  products: AdminProductAssignment[],
  workspace?: Awaited<ReturnType<typeof fetchAdminProductWorkspace>> | null,
): AdminProductAssignment[] {
  const byCode = new Map(
    (workspace?.products || []).map((p) => [String(p.code || '').trim().toUpperCase(), p]),
  );
  return sortLicensedProductsByCatalogOrder(
    dedupeLicensedProductsByCatalog(products).map((p) => {
      const meta = byCode.get(String(p.productCode || '').trim().toUpperCase());
      return {
        ...p,
        productCode: p.productCode,
        productName: meta?.name || p.productName,
        sortOrder: meta?.sortOrder ?? p.sortOrder,
        posterUrl: meta?.posterUrl || p.posterUrl,
        updatedAt: meta?.updatedAt || p.updatedAt,
      };
    }),
    workspace?.products,
  );
}

function buildTeacherCatalogFromSubjects(
  dashboard: Awaited<ReturnType<typeof fetchTeacherDashboard>>,
  subjects: TeacherLearningSubject[],
  includeAbacus?: boolean,
): { products: AdminProductAssignment[]; items: AdminLearningPathRow[] } {
  const scope = dashboard?.productScope ?? null;
  const prods = dedupeLicensedProductsByCatalog(
    licensedForMyPrograms(
      assignedProductsFromScope(scope).map((p) => ({
        productCode: p.productCode,
        productName: p.productName,
        posterUrl: p.posterUrl,
        updatedAt: p.updatedAt,
        sortOrder: p.sortOrder,
      })),
      includeAbacus,
    ),
  );
  const items = flattenTeacherLearningPathRows(subjects);
  const filtered = filterLearningPathsToLicensedProducts(items, prods);
  return {
    products: prods,
    items: scope ? filterLearningPathsToLicensedScope(filtered, scope) : filtered,
  };
}

/** Restore warm catalog from memory or persisted screen cache. */
export async function hydrateStreamingLearningPathCatalog(audience: PathsAudience): Promise<void> {
  if (audience === 'admin') {
    await Promise.all([hydrateAdminHomeFromScreenCache(), hydrateAdminLearningPathsFromScreenCache()]);
    return;
  }
  if (audience === 'teacher') {
    const { hydrateTeacherDashboardFromScreenCache } = await import('@/src/lib/teacher-api');
    await Promise.all([
      hydrateTeacherLearningPathsFromScreenCache(),
      hydrateTeacherDashboardFromScreenCache(),
    ]);
    return;
  }
  if (audience === 'student') {
    const { hydrateStudentDashboardFromDisk, hydrateStudentLearningPathsFromScreenCache } = await import(
      '@/src/lib/student'
    );
    await Promise.all([
      hydrateStudentDashboardFromDisk(),
      hydrateStudentLearningPathsFromScreenCache(),
    ]);
  }
}

/** Instant catalog from warm cache (no network). */
export function peekStreamingLearningPathCatalog(audience: PathsAudience): {
  products: AdminProductAssignment[];
  items: AdminLearningPathRow[];
  licensedScope: import('@/src/lib/teacher-api').TeacherProductScope | null;
} | null {
  if (audience === 'teacher') {
    const dashboard = getCachedTeacherDashboard();
    const subjects = getCachedTeacherLearningPaths();
    if (dashboard === undefined && subjects === undefined) return null;
    const built = buildTeacherCatalogFromSubjects(dashboard ?? null, subjects ?? []);
    return { ...built, licensedScope: dashboard?.productScope ?? null };
  }

  if (audience === 'admin') {
    const workspace = getCachedAdminProductWorkspace();
    const paths = getCachedAdminLearningPaths();
    if (workspace === undefined && paths === undefined) return null;
    const prods = adminProductsFromWorkspace(workspace ?? null);
    const products = toBrowseProductAssignments(prods, workspace ?? null);
    const adminScope = buildSchoolAdminProductScope(workspace ?? null);
    const filtered = paths ? filterLearningPathsToLicensedProducts(paths, products) : [];
    return {
      products,
      items: adminScope ? filterLearningPathsToLicensedScope(filtered, adminScope) : filtered,
      licensedScope: adminScope,
    };
  }

  if (audience === 'student') {
    const bootstrap = getCachedDashboardBootstrap();
    const paths = getCachedStudentLearningPaths();
    if (bootstrap === undefined && paths === undefined) return null;
    const products = studentProductsFromBootstrap(bootstrap ?? null);
    const studentScope = buildStudentProductScope(bootstrap ?? null);
    const rawItems = paths
      ? products.length
        ? filterLearningPathsToLicensedProducts(paths, products)
        : paths
      : [];
    const items = studentScope
      ? filterLearningPathsToLicensedScope(rawItems, studentScope)
      : rawItems;
    return { products, items, licensedScope: studentScope };
  }

  return null;
}

/** Licensed product list only - fast path for My Programs tiles. */
export async function fetchStreamingLearningPathProducts(
  audience: PathsAudience,
  includeAbacus?: boolean,
): Promise<AdminProductAssignment[]> {
  if (audience === 'admin') {
    const workspace = await fetchAdminProductWorkspace();
    const adminScope = buildSchoolAdminProductScope(workspace ?? null);
    return toBrowseProductAssignments(
      dedupeLicensedProductsByCatalog(
        licensedForMyPrograms(
          assignedProductsFromScope(adminScope).map((p) => ({
            productCode: p.productCode,
            productName: p.productName,
          })),
          includeAbacus,
        ),
      ),
      workspace,
    );
  }
  if (audience === 'teacher') {
    const dashboard = await fetchTeacherDashboard();
    return dedupeLicensedProductsByCatalog(
      licensedForMyPrograms(
        assignedProductsFromScope(dashboard?.productScope ?? null).map((p) => ({
          productCode: p.productCode,
          productName: p.productName,
          posterUrl: p.posterUrl,
          updatedAt: p.updatedAt,
          sortOrder: p.sortOrder,
        })),
        includeAbacus,
      ),
    );
  }
  if (audience === 'student') {
    const bootstrap = await fetchDashboardBootstrap();
    return studentProductsFromBootstrap(bootstrap, includeAbacus);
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
  licensedScope: import('@/src/lib/teacher-api').TeacherProductScope | null;
}> {
  if (audience === 'admin') {
    const [workspace, paths] = await Promise.all([
      fetchAdminProductWorkspace(opts),
      fetchAdminLearningPaths(opts),
    ]);
    const adminScope = buildSchoolAdminProductScope(workspace ?? null);
    const prods = dedupeLicensedProductsByCatalog(
      licensedForMyPrograms(
        assignedProductsFromScope(adminScope).map((p) => ({
          productCode: p.productCode,
          productName: p.productName,
          posterUrl: p.posterUrl,
          updatedAt: p.updatedAt,
          sortOrder: p.sortOrder,
        })),
        opts?.includeAbacus,
      ),
    );
    const products = toBrowseProductAssignments(prods, workspace);
    const filtered = filterLearningPathsToLicensedProducts(paths, products);
    return {
      products,
      items: adminScope ? filterLearningPathsToLicensedScope(filtered, adminScope) : filtered,
      licensedScope: adminScope,
    };
  }

  if (audience === 'teacher') {
    const [dashboard, subjects] = await Promise.all([
      fetchTeacherDashboard(opts),
      fetchTeacherLearningPaths(undefined, opts),
    ]);
    const built = buildTeacherCatalogFromSubjects(dashboard, subjects, opts?.includeAbacus);
    return { ...built, licensedScope: dashboard?.productScope ?? null };
  }

  if (audience === 'student') {
    const [bootstrap, primary] = await Promise.all([
      fetchDashboardBootstrap(opts),
      fetchStudentLearningPathRows(opts),
    ]);
    const products = studentProductsFromBootstrap(bootstrap, opts?.includeAbacus);
    const studentScope = buildStudentProductScope(bootstrap);
    let contentRows = primary.rows;
    if (!primary.ok) {
      contentRows = await fetchStudentLearningPathsChannelFallback();
    }
    const licensed = products.length
      ? filterLearningPathsToLicensedProducts(contentRows, products)
      : contentRows;
    const items = studentScope
      ? filterLearningPathsToLicensedScope(licensed, studentScope)
      : licensed;
    return { products, items, licensedScope: studentScope };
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
    ...learningPathRows.rows.map(mapChannelRow),
    ...ottRows.rows.map(mapChannelRow),
  ]);
  return { products: prods, items: merged, licensedScope: null };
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

/** Recent dashboard videos - same licensed catalog as My Classes so deep links resolve. */
export async function fetchRecentPathVideos(audience: OttAudience | 'super-admin'): Promise<OttCatalogItem[]> {
  if (audience === 'super-admin') {
    const ottRows = (await fetchChannelContent('ott')).rows;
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
