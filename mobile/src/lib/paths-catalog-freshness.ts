import type { PathsAudience } from '@/src/lib/paths-navigation';

const lastCatalogNetworkAt: Partial<Record<PathsAudience, number>> = {};

export const PATHS_CATALOG_FRESH_MS = 90_000;

export function markPathsCatalogFresh(audience: PathsAudience): void {
  lastCatalogNetworkAt[audience] = Date.now();
}

export function pathsCatalogIsFresh(
  audience: PathsAudience,
  ttlMs = PATHS_CATALOG_FRESH_MS,
): boolean {
  const at = lastCatalogNetworkAt[audience] || 0;
  return at > 0 && Date.now() - at < ttlMs;
}

export function resetPathsCatalogFreshness(): void {
  for (const key of Object.keys(lastCatalogNetworkAt)) {
    delete lastCatalogNetworkAt[key as PathsAudience];
  }
}
