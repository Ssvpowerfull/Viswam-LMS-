import type { PathTopicFolder } from '@/src/lib/super-admin/path-topic-folders';
import { readScreenCache, writeScreenCache } from '@/src/lib/screen-cache';

const CACHE_KEY = 'super-admin:path-topic-folders:all';

let memoryCache: PathTopicFolder[] | null = null;

export function peekAllPathTopicFoldersCache(): PathTopicFolder[] | null {
  return memoryCache?.length ? memoryCache : null;
}

export async function hydrateAllPathTopicFoldersCache(): Promise<PathTopicFolder[] | null> {
  if (memoryCache?.length) return memoryCache;

  const persisted = await readScreenCache<PathTopicFolder[]>(CACHE_KEY);
  if (!persisted?.length) return null;
  memoryCache = persisted;
  return persisted;
}

export function persistAllPathTopicFoldersCache(rows: PathTopicFolder[]): void {
  if (!rows.length) return;
  memoryCache = rows;
  void writeScreenCache(CACHE_KEY, rows);
}

export function clearAllPathTopicFoldersCache(): void {
  memoryCache = null;
}
