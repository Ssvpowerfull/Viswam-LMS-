import {
  buildSchoolAdminProductScope,
  fetchAdminLearningPaths,
  fetchAdminProductWorkspace,
  filterLearningPathsToLicensedProducts,
  getCachedAdminLearningPaths,
  groupLearningPathsByClass,
  type AdminLearningPathRow,
  type AdminProductAssignment,
} from '@/src/lib/admin-api';
import { sortByCatalogOrder } from '@/src/lib/catalog-order';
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
  type TeacherLearningSubject,
} from '@/src/lib/teacher-api';
import type { PathsAudience } from '@/src/lib/paths-navigation';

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
        subject: { name: subject.name },
      });
    }
  }
  return sortByCatalogOrder(rows);
}

function buildTeacherCatalogFromSubjects(
  dashboard: Awaited<ReturnType<typeof fetchTeacherDashboard>>,
  subjects: TeacherLearningSubject[],
): { products: AdminProductAssignment[]; items: AdminLearningPathRow[] } {
  const prods =
    dashboard?.productScope?.products?.map((p) => ({
      productCode: p.productCode,
      productName: p.productName,
    })) ?? [];
  const items = flattenTeacherSubjects(subjects);
  const licensed = prods.length
    ? items.filter((row) => prods.some((p) => p.productCode === row.productCode))
    : items;
  return { products: prods, items: licensed };
}

/** Instant catalog from warm cache (no network). */
export function peekStreamingLearningPathCatalog(audience: PathsAudience): {
  products: AdminProductAssignment[];
  items: AdminLearningPathRow[];
} | null {
  if (audience === 'teacher') {
    const dashboard = getCachedTeacherDashboard();
    const subjects = getCachedTeacherLearningPaths();
    if (dashboard === undefined || subjects === undefined) return null;
    return buildTeacherCatalogFromSubjects(dashboard, subjects);
  }

  if (audience === 'admin') {
    const paths = getCachedAdminLearningPaths();
    if (paths === undefined) return null;
    return { products: [], items: paths };
  }

  return null;
}

export async function loadStreamingLearningPathCatalog(
  audience: PathsAudience,
  opts?: { refresh?: boolean },
): Promise<{
  products: AdminProductAssignment[];
  items: AdminLearningPathRow[];
}> {
  if (audience === 'admin') {
    const [workspace, paths] = await Promise.all([
      fetchAdminProductWorkspace(opts),
      fetchAdminLearningPaths(opts),
    ]);
    const scope = buildSchoolAdminProductScope(workspace);
    const prods =
      scope?.products?.map((p) => ({
        productCode: p.productCode,
        productName: p.productName,
      })) ?? [];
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
    return buildTeacherCatalogFromSubjects(dashboard, subjects);
  }

  const products: Product[] = await fetchProducts();
  const prods = products.map((p) => ({ productCode: p.code, productName: p.name }));
  const [learningPathRows, ottRows] = await Promise.all([
    fetchChannelContent('learning_path'),
    fetchChannelContent('ott'),
  ]);
  const merged = sortByCatalogOrder([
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
    return sortByCatalogOrder(ottRows.map(mapChannelRow))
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
