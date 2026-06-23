export type CatalogOrderRow = {
  catalogOrder?: number | null;
  createdAt?: string | Date | null;
  title?: string | null;
};

/** Match backend compareContentCatalogOrder — lower catalogOrder first, then createdAt. */
export function compareCatalogOrder(a: CatalogOrderRow, b: CatalogOrderRow): number {
  const oa = typeof a?.catalogOrder === 'number' && a.catalogOrder > 0 ? a.catalogOrder : 0;
  const ob = typeof b?.catalogOrder === 'number' && b.catalogOrder > 0 ? b.catalogOrder : 0;
  if (oa > 0 && ob > 0 && oa !== ob) return oa - ob;
  if (oa > 0 && ob === 0) return -1;
  if (oa === 0 && ob > 0) return 1;
  const ta = a?.createdAt ? new Date(a.createdAt).getTime() : 0;
  const tb = b?.createdAt ? new Date(b.createdAt).getTime() : 0;
  if (ta !== tb) return ta - tb;
  return String(a?.title || '').localeCompare(String(b?.title || ''));
}

export function sortByCatalogOrder<T extends CatalogOrderRow>(items: T[]): T[] {
  return [...items].sort(compareCatalogOrder);
}
