import type { PathsAudience } from '@/src/lib/paths-navigation';
import {
  hydrateStreamingLearningPathCatalog,
  loadStreamingLearningPathCatalog,
} from '@/src/lib/learning-paths-catalog';
import {
  hydrateLicensedPathTopicFolders,
  loadLicensedPathTopicFolders,
} from '@/src/lib/path-topic-folders';
import { markPathsCatalogFresh } from '@/src/lib/paths-catalog-freshness';

function pathsFolderRole(audience: PathsAudience): 'admin' | 'teacher' | 'student' | null {
  if (audience === 'admin') return 'admin';
  if (audience === 'teacher') return 'teacher';
  if (audience === 'student') return 'student';
  return null;
}

const prefetchedAudiences = new Set<string>();

export function resetPathsPrefetchState(): void {
  prefetchedAudiences.clear();
}

function prefetchKey(audience: PathsAudience, includeAbacus?: boolean): string {
  return `${audience}:${includeAbacus ? '1' : '0'}`;
}

/** Warm My Programs catalog + folders before the paths screen opens. */
export function prefetchPathsBrowseData(
  audience: PathsAudience,
  opts?: { includeAbacus?: boolean; force?: boolean },
): void {
  const key = prefetchKey(audience, opts?.includeAbacus);
  if (!opts?.force && prefetchedAudiences.has(key)) return;
  prefetchedAudiences.add(key);
  void hydrateStreamingLearningPathCatalog(audience).then(() => {
    // Soft load only - never refresh:true (that bypasses coalesce and duplicates layout+home prefetch).
    void loadStreamingLearningPathCatalog(audience, {
      includeAbacus: opts?.includeAbacus,
    })
      .then((catalog) => {
        // Mark the browse screen fresh so it opens instantly instead of refetching.
        if (catalog.products.length || catalog.items.length) {
          markPathsCatalogFresh(audience);
        }
      })
      .catch(() => {});
  });

  // Kick products early so tiles can paint before full content rows finish.
  void import('@/src/lib/learning-paths-catalog').then(({ fetchStreamingLearningPathProducts }) => {
    void fetchStreamingLearningPathProducts(audience, opts?.includeAbacus).catch(() => {});
  });

  const role = pathsFolderRole(audience);
  if (!role) return;

  void hydrateLicensedPathTopicFolders(role).then(() => {
    void loadLicensedPathTopicFolders(role).catch(() => {});
  });
}

/** Warm Super Admin Paths products, folders, and catalog in the background. */
export function prefetchSuperAdminPathsData(): void {
  void import('@/src/lib/super-admin/products').then(({ fetchProducts }) => {
    void fetchProducts().catch(() => {});
  });
  void import('@/src/lib/super-admin/path-topic-folders').then(
    ({ hydrateAllPathTopicFoldersCache, loadAllPathTopicFolders }) => {
      void hydrateAllPathTopicFoldersCache();
      void loadAllPathTopicFolders().catch(() => {});
    },
  );
  void import('@/src/lib/super-admin/paths-catalog').then(
    ({ hydratePathsCatalogCache, loadSuperAdminPathsCatalog }) => {
      void hydratePathsCatalogCache();
      void loadSuperAdminPathsCatalog().catch(() => {});
    },
  );
}
