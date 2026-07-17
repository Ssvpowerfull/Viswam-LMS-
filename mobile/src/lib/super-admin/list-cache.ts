import { readScreenCache, writeScreenCache } from '@/src/lib/screen-cache';

/**
 * Memory + disk stale-while-revalidate cache for super-admin list data.
 * Same pattern as paths-catalog-cache — seed screens instantly, refresh in background.
 */
export function createListCache<T>(cacheKey: string) {
  let memory: T[] | null = null;

  return {
    peek(): T[] | null {
      return memory?.length ? memory : null;
    },
    async hydrate(): Promise<T[] | null> {
      if (memory?.length) return memory;
      const persisted = await readScreenCache<T[]>(cacheKey);
      if (!persisted?.length) return null;
      memory = persisted;
      return persisted;
    },
    persist(rows: T[]): void {
      if (!rows.length) return;
      memory = rows;
      void writeScreenCache(cacheKey, rows);
    },
    clear(): void {
      memory = null;
    },
  };
}
