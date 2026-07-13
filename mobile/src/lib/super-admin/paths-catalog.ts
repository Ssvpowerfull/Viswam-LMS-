import { sortByCatalogOrder } from '@/src/lib/catalog-order';

import type { AdminLearningPathRow } from '@/src/lib/admin-api';

import { productCodesMatchCatalog } from '@/src/lib/product-catalog';

import { fetchChannelContent, type ChannelContent } from '@/src/lib/super-admin/content';
import {
  hydratePathsCatalogCache,
  peekPathsCatalogCache,
  persistPathsCatalogCache,
} from '@/src/lib/super-admin/paths-catalog-cache';

function normalizeFolderId(value: unknown): string | undefined {

  if (value == null || value === '') return undefined;

  if (typeof value === 'object' && value !== null && '_id' in value) {

    const id = (value as { _id?: unknown })._id;

    return id != null ? String(id).trim() : undefined;

  }

  const id = String(value).trim();

  return id || undefined;

}



function resolvePathRowProductCode(row: {

  productCode?: string;

  subject?: { productCode?: string; name?: string } | string;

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

      : typeof row.subject === 'string'

        ? { name: row.subject }

        : undefined;

  const productCode = resolvePathRowProductCode(row) || row.productCode;

  const classNumber =

    row.classNumber != null

      ? String(row.classNumber)

      : subject && typeof subject === 'object' && subject.classNumber != null

        ? String(subject.classNumber)

        : undefined;

  return {

    _id: String(row._id || ''),

    title: row.title,

    type: row.type,

    fileUrl: row.fileUrl,

    fileUrls: row.fileUrls,

    downloadUrl: row.downloadUrl,

    streamVideoId: row.streamVideoId,

    classNumber,

    productCode,

    contentChannel: row.contentChannel,

    catalogOrder: row.catalogOrder,

    createdAt: row.createdAt,

    topic: row.topic,

    pathTopicFolderId: normalizeFolderId(row.pathTopicFolderId),

    subject,

  };

}



/** Super-admin paths catalog — Content Studio (YouTube + PDFs) and OTT channel content merged. */
async function fetchSuperAdminPathsCatalogNetwork(): Promise<{
  rows: AdminLearningPathRow[];
  errors: string[];
  curriculumUnavailable: boolean;
}> {
  const [learningPath, ott, curriculum] = await Promise.all([
    fetchChannelContent('learning_path'),
    fetchChannelContent('ott'),
    fetchChannelContent('curriculum'),
  ]);

  const curriculumUnavailable = Boolean(
    curriculum.error?.toLowerCase().includes('invalid channel'),
  );

  const errors = [learningPath.error, ott.error]
    .filter((message): message is string => Boolean(message))
    .concat(curriculum.error && !curriculumUnavailable ? [curriculum.error] : []);

  return {
    rows: sortByCatalogOrder(
      [...learningPath.rows, ...ott.rows, ...curriculum.rows].map(mapChannelRow),
    ),
    errors,
    curriculumUnavailable,
  };
}

export async function loadSuperAdminPathsCatalog(opts?: {
  refresh?: boolean;
}): Promise<{
  rows: AdminLearningPathRow[];
  errors: string[];
  curriculumUnavailable: boolean;
}> {
  if (!opts?.refresh) {
    const warm = peekPathsCatalogCache() ?? (await hydratePathsCatalogCache());
    if (warm?.length) {
      void fetchSuperAdminPathsCatalogNetwork().then((result) => {
        if (result.rows.length) persistPathsCatalogCache(result.rows);
      });
      return { rows: warm, errors: [], curriculumUnavailable: false };
    }
  }

  const result = await fetchSuperAdminPathsCatalogNetwork();
  if (result.rows.length) persistPathsCatalogCache(result.rows);
  return result;
}

export { peekPathsCatalogCache, hydratePathsCatalogCache } from '@/src/lib/super-admin/paths-catalog-cache';



export function catalogRowsForProduct(

  rows: AdminLearningPathRow[],

  productCode: string,

  productName?: string,

): AdminLearningPathRow[] {

  const code = String(productCode || '').trim();

  if (!code) return rows;

  return rows.filter((row) => {

    const rowCode = resolvePathRowProductCode(row);

    if (!rowCode) return false;

    const subjectName =

      typeof row.subject === 'object' ? row.subject?.name : undefined;

    return productCodesMatchCatalog(

      code,

      rowCode,

      subjectName || productName,

      productName,

    );

  });

}



export function rowAssignedToFolder(row: AdminLearningPathRow, folderId: string): boolean {

  const assigned = normalizeFolderId(row.pathTopicFolderId);

  const want = String(folderId || '').trim();

  return Boolean(assigned && want && assigned === want);

}



export function isOttCatalogRow(row: AdminLearningPathRow): boolean {

  return String(row.contentChannel || '').toLowerCase() === 'ott';

}



export function isContentStudioPathRow(row: AdminLearningPathRow): boolean {

  const ch = String(row.contentChannel || '').toLowerCase();

  return ch === 'learning_path' || ch === 'curriculum' || !ch;

}


