import type { AdminLearningPathRow } from '@/src/lib/admin-api';
import { readScreenCache, writeScreenCache } from '@/src/lib/screen-cache';

const CACHE_KEY = 'super-admin:paths-catalog';

let memoryCache: AdminLearningPathRow[] | null = null;

export function peekPathsCatalogCache(): AdminLearningPathRow[] | null {
  return memoryCache?.length ? memoryCache : null;
}

export async function hydratePathsCatalogCache(): Promise<AdminLearningPathRow[] | null> {
  if (memoryCache?.length) return memoryCache;

  const persisted = await readScreenCache<AdminLearningPathRow[]>(CACHE_KEY);
  if (!persisted?.length) return null;
  memoryCache = persisted;
  return persisted;
}

export function persistPathsCatalogCache(rows: AdminLearningPathRow[]): void {
  if (!rows.length) return;
  memoryCache = rows;
  void writeScreenCache(CACHE_KEY, rows);
}

export function clearPathsCatalogCache(): void {
  memoryCache = null;
}
