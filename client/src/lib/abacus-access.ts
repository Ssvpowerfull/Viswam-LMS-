import type { AbacusPortalCatalogLevel } from '@/lib/abacus-api';

/**
 * Canonical Abacus progression — keep in sync with
 * `backend/constants/abacusCatalog.js` → `DEFAULT_ABACUS_LEVEL_FLOW`.
 * Multiple levels may share a rank (unlocked together).
 * Assigned ceiling unlocks every row with rank ≤ ceiling (e.g. Juniors J1 → SJ1–SJ3 + J1 + SJ4).
 */
export const DEFAULT_ABACUS_LEVEL_FLOW: ReadonlyArray<{
  category: string;
  level: string;
  rank: number;
  label: string;
}> = [
  { category: 'Star Juniors', level: 'SJ1', rank: 1, label: 'Level 1 (Direct Addition)' },
  { category: 'Star Juniors', level: 'SJ2', rank: 2, label: 'Level 2 (Direct Add & Sub)' },
  { category: 'Star Juniors', level: 'SJ3', rank: 3, label: "Level 3 (5's Complement Addition)" },
  { category: 'Juniors', level: 'J1', rank: 4, label: "Level 1 (Direct, 5's Complement Add & Sub)" },
  { category: 'Star Juniors', level: 'SJ4', rank: 4, label: "Level 4 (5's Complement Add & Sub)" },
  { category: 'Seniors', level: 'S1', rank: 5, label: "Level 1 (Direct, 5's & 10's Complement)" },
  { category: 'Juniors', level: 'J2', rank: 5, label: "Level 2 (10's Complement Add & Sub)" },
  { category: 'Juniors', level: 'J3', rank: 6, label: 'Level 3 (Mixed Complement Add & Sub)' },
  { category: 'Seniors', level: 'S2', rank: 6, label: 'Level 2 (Mixed Complement)' },
  { category: 'Juniors', level: 'J4', rank: 7, label: 'Level 4 (Mastering up to 4 Rows)' },
  { category: 'Seniors', level: 'S3', rank: 7, label: 'Level 3 (Mastering)' },
  { category: 'Seniors', level: 'S4', rank: 8, label: 'Level 4 (Mastering + Multiplication)' },
  { category: 'Seniors', level: 'S5', rank: 9, label: 'Level 5 (Division)' },
  { category: 'Seniors', level: 'S6', rank: 10, label: 'Level 6 (Decimal)' },
  { category: 'Seniors', level: 'S7', rank: 11, label: 'Level 7 (Decimal Multiplication)' },
  { category: 'Seniors', level: 'S8', rank: 12, label: 'Level 8 (BODMAS)' },
  { category: 'Seniors', level: 'S9', rank: 13, label: 'Level 9 (Square Roots & Percent)' },
  { category: 'Seniors', level: 'S10', rank: 14, label: 'Level 10 (Final Level)' },
];

export type AbacusRankRow = (typeof DEFAULT_ABACUS_LEVEL_FLOW)[number];

/** Global rank for an assigned category + level (0 if unknown). */
export function getGlobalRank(category: string, level: string): number {
  const cat = String(category || '').trim().toLowerCase();
  const lvl = String(level || '').trim().toLowerCase();
  if (!cat || !lvl) return 0;
  const row = DEFAULT_ABACUS_LEVEL_FLOW.find(
    (entry) => entry.category.toLowerCase() === cat && entry.level.toLowerCase() === lvl,
  );
  return row?.rank || 0;
}

/** True when person's level is at or below the assigned ceiling (same or lower global rank). */
export function isWithinRankCeiling(
  category: string,
  level: string,
  ceilingCategory: string,
  ceilingLevel: string,
): boolean {
  const personRank = getGlobalRank(category, level);
  const ceilingRank = getGlobalRank(ceilingCategory, ceilingLevel);
  if (!ceilingRank || !personRank) return false;
  return personRank <= ceilingRank;
}

/** All flow rows unlocked for a user rank (inclusive). */
export function levelsAtOrBelowRank(userRank: number): AbacusRankRow[] {
  if (!userRank || userRank < 1) return [];
  return DEFAULT_ABACUS_LEVEL_FLOW.filter((row) => row.rank <= userRank);
}

/** Catalog-shaped list of categories/levels unlocked up to userRank. */
export function catalogForUserRank(userRank: number): Array<{
  category: string;
  levels: Array<{ level_name: string; Dropdown_names: string; rank: number }>;
}> {
  const allowed = levelsAtOrBelowRank(userRank);
  const byCat = new Map<string, Map<string, { level_name: string; Dropdown_names: string; rank: number }>>();

  for (const row of allowed) {
    if (!byCat.has(row.category)) byCat.set(row.category, new Map());
    const levelMap = byCat.get(row.category)!;
    const key = row.level.toLowerCase();
    if (levelMap.has(key)) continue;
    levelMap.set(key, {
      level_name: row.level,
      Dropdown_names: row.label,
      rank: row.rank,
    });
  }

  return [...byCat.entries()].map(([category, levelMap]) => ({
    category,
    levels: [...levelMap.values()].sort((a, b) => a.rank - b.rank),
  }));
}

/** Human-readable list of everything unlocked up to userRank. */
export function formatAllowedAccessSummary(userRank: number): string {
  const allowed = catalogForUserRank(userRank);
  if (!allowed.length) return '';
  return allowed
    .map((cat) => {
      const levels = cat.levels.map((l) => l.level_name);
      if (!levels.length) return cat.category;
      const first = levels[0];
      const last = levels[levels.length - 1];
      const range = first === last ? first : `${first}–${last}`;
      return `${cat.category} (${range})`;
    })
    .join(', ');
}

/** Label for assigned ceiling (max category + level). */
export function formatAbacusCeilingLabel(category: string, level: string): string {
  if (!category && !level) return '—';
  if (!level) return category;
  return `${category} · ${level}`;
}

/**
 * Full unlocked access: prefer API accessSummary; otherwise compute from ceiling
 * so “Juniors · J1 unlocks all prior” still shows without a round-trip.
 */
export function formatAbacusAccessDisplay(
  accessSummary?: string,
  category?: string,
  level?: string,
): string {
  if (accessSummary?.trim()) return accessSummary.trim();
  const rank = getGlobalRank(category || '', level || '');
  if (rank) {
    const summary = formatAllowedAccessSummary(rank);
    if (summary) return summary;
  }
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
