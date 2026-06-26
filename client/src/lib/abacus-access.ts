import type { AbacusPortalCatalogLevel } from '@/lib/abacus-api';

/** Label for assigned ceiling (max category + level). */
export function formatAbacusCeilingLabel(category: string, level: string): string {
  if (!category && !level) return '—';
  if (!level) return category;
  return `${category} · ${level}`;
}

/** Full unlocked access from API accessSummary, with ceiling fallback. */
export function formatAbacusAccessDisplay(
  accessSummary?: string,
  category?: string,
  level?: string,
): string {
  if (accessSummary?.trim()) return accessSummary.trim();
  return formatAbacusCeilingLabel(category || '', level || '');
}

export function uniqueLevelChipItems(
  levels: AbacusPortalCatalogLevel[] | undefined,
): Array<{ id: string; label: string }> {
  const seen = new Set<string>();
  const out: Array<{ id: string; label: string }> = [];
  for (const l of levels || []) {
    const id = l.level_name;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: l.Dropdown_names || l.level_name });
  }
  return out;
}
