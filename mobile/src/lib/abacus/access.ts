import type { AbacusPortalCatalogLevel } from './types';

export function formatAbacusCeilingLabel(category: string, level: string): string {
  if (!category && !level) return '-';
  if (!level) return category;
  return `${category} · ${level}`;
}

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

export function uniqueCategoryChipItems(
  categories: Array<{ category: string }>,
): Array<{ id: string; label: string }> {
  const seen = new Set<string>();
  const out: Array<{ id: string; label: string }> = [];
  for (const c of categories) {
    const id = c.category;
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, label: id });
  }
  return out;
}
