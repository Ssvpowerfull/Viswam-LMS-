import { useSearch, useLocation } from "wouter";

/** Read `?tab=` from the current URL (desktop bottom bar navigation). */
export function useUrlTabParam(
  validTabs: ReadonlySet<string>,
  defaultTab = "overview",
  aliases?: Record<string, string>,
): string {
  const search = useSearch();
  const q = search.startsWith("?") ? search.slice(1) : search;
  const raw = new URLSearchParams(q).get("tab");
  if (raw && aliases?.[raw]) return aliases[raw];
  if (raw && validTabs.has(raw)) return raw;
  return defaultTab;
}

/** Full path + query for matching desktop tab highlights. */
export function usePathWithSearch(): string {
  const [path] = useLocation();
  const search = useSearch();
  return search ? `${path}?${search}` : path;
}
