import { sortByCatalogOrder } from '@/src/lib/catalog-order';
import type { AdminLearningPathRow } from '@/src/lib/admin-api';
import { productCodesMatchCatalog } from '@/src/lib/product-catalog';
import { fetchChannelContent, type ChannelContent } from '@/src/lib/super-admin/content';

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

/** Super-admin paths catalog — learning_path + OTT channel content merged. */
export async function loadSuperAdminPathsCatalog(): Promise<AdminLearningPathRow[]> {
  const [learningPathRows, ottRows] = await Promise.all([
    fetchChannelContent('learning_path'),
    fetchChannelContent('ott'),
  ]);
  return sortByCatalogOrder([...learningPathRows, ...ottRows].map(mapChannelRow));
}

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
    return productCodesMatchCatalog(code, rowCode, subjectName || productName);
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
  return String(row.contentChannel || '').toLowerCase() === 'learning_path';
}
