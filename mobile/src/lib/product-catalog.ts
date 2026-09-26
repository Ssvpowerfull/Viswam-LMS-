import type { ImageSourcePropType } from 'react-native';
import type { Ionicons } from '@expo/vector-icons';
import { getProductPoster, normalizePosterKey } from '@/src/lib/product-posters';
import {
  withLmsAbacusProductAssignments,
} from '@/src/lib/school-abacus';
import { isOpenAccessProduct, isOpenAccessProductGroup, normalizeProductGroup } from '@/src/lib/product-groups';
import type { OpenAccessProductGroup } from '@/src/lib/product-groups';

export type PlatformProductCatalogEntry = {
  key: string;
  aliases: string[];
  name: string;
  subtitle: string;
  gradient: [string, string];
  icon: keyof typeof Ionicons.glyphMap;
};

/** Canonical SkillHour product lineup - used for dashboard rails and banners. */
export const PLATFORM_PRODUCT_CATALOG: PlatformProductCatalogEntry[] = [
  {
    key: 'eel',
    aliases: ['eel', 'experiential english', 'english learning'],
    name: 'EEL',
    subtitle: 'Experiential English Learning',
    gradient: ['#4c1d95', '#7c3aed'],
    icon: 'language-outline',
  },
  {
    key: 'iit_prime',
    aliases: ['iit prime', 'iit_prime', 'iitprime', 'prime+', 'prime', 'competency oriented'],
    name: 'IIT Prime',
    subtitle: 'Competency oriented program',
    gradient: ['#0B1F3A', '#1e4a7a'],
    icon: 'rocket-outline',
  },
  {
    key: 'iit_risers',
    aliases: ['iit risers', 'iit_risers', 'iitrisers', 'risers+', 'risers', 'concept oriented'],
    name: 'IIT Risers',
    subtitle: 'Concept oriented program',
    gradient: ['#134e4a', '#0d9488'],
    icon: 'trending-up-outline',
  },
  {
    key: 'iit_winners',
    aliases: ['iit winners', 'iit_winners', 'iitwinners', 'winners+', 'winners', 'competitive oriented'],
    name: 'IIT Winners',
    subtitle: 'Competitive oriented program',
    gradient: ['#78350f', '#D4AF37'],
    icon: 'trophy-outline',
  },
  {
    key: 'abacus',
    aliases: ['abacus', 'abacus_level', 'abacus level'],
    name: 'Abacus',
    subtitle: 'Enhanced skill features',
    gradient: ['#0B1F3A', '#2563eb'],
    icon: 'calculator-outline',
  },
  {
    key: 'vedic_math',
    aliases: ['vedic math', 'vedic_math', 'vedic', 'vedicmath'],
    name: 'Vedic Math',
    subtitle: 'Holistic math development',
    gradient: ['#1e3a5f', '#0369a1'],
    icon: 'sparkles-outline',
  },
  {
    key: 'brain_bytes',
    aliases: ['brain bytes', 'brain_bytes', 'brainbytes', 'ab'],
    name: 'Brain Bytes',
    subtitle: 'Short learning bytes & activities',
    gradient: ['#1e3a5f', '#7c3aed'],
    icon: 'bulb-outline',
  },
  {
    key: 'financial_literacy',
    aliases: [
      'fle',
      'financial literacy',
      'entrepreneurship',
      'financial_literacy',
      'financial_literacy__entrepreneur',
    ],
    name: 'Financial Literacy & Entrepreneurship',
    subtitle: 'Money skills & entrepreneurship',
    gradient: ['#1e3a5f', '#0369a1'],
    icon: 'cash-outline',
  },
  {
    key: 'reasoning_aptitude',
    aliases: ['reasoning', 'aptitude', 'reasoning & aptitude'],
    name: 'Reasoning & Aptitude',
    subtitle: 'Logic, problem solving & tests',
    gradient: ['#581c87', '#9333ea'],
    icon: 'extension-puzzle-outline',
  },
];

export type DashboardProgramTile = PlatformProductCatalogEntry & {
  productCode?: string;
  productName?: string;
  assigned: boolean;
  structureType?: string;
  productGroup?: string;
  /** Optional bundled poster artwork; falls back to gradient + icon. */
  image?: ImageSourcePropType;
};

type CatalogProductBrief = {
  productCode: string;
  productName?: string;
  posterUrl?: string;
  posterCacheKey?: string;
  updatedAt?: string;
  productGroup?: string;
  openAccess?: boolean;
};

function isOpenAccessAssigned(
  product: { productCode?: string; productGroup?: string; openAccess?: boolean; productName?: string },
  catalog?: CatalogProductBrief[] | null,
): boolean {
  if (looksLikeOpenAccessCatalogRow(product)) return true;
  const code = String(product.productCode || '').trim().toUpperCase();
  if (!code || !catalog?.length) return false;
  return catalog.some(
    (row) =>
      looksLikeOpenAccessCatalogRow(row) &&
      String(row.productCode || '').trim().toUpperCase() === code,
  );
}

function looksLikeOpenAccessCatalogRow(product: {
  productCode?: string;
  productName?: string;
  productGroup?: string;
  openAccess?: boolean;
}): boolean {
  if (isOpenAccessProduct(product)) return true;
  if (isOpenAccessProductGroup(product.productGroup)) return true;
  const group = normalizeProductGroup(product.productGroup || product.productName || product.productCode);
  return group === 'Vocational Courses' || group === 'Edutalks';
}

function buildOpenAccessGroupTiles(
  catalog: CatalogProductBrief[] | null | undefined,
  group: OpenAccessProductGroup,
): DashboardProgramTile[] {
  if (!catalog?.length) return [];
  const tiles: DashboardProgramTile[] = [];
  const seen = new Set<string>();
  for (const product of catalog) {
    if (!looksLikeOpenAccessCatalogRow(product)) continue;
    const resolvedGroup =
      normalizeProductGroup(product.productGroup) ||
      normalizeProductGroup(product.productName) ||
      normalizeProductGroup(product.productCode);
    if (resolvedGroup !== group) continue;
    const code = String(product.productCode || '').trim();
    if (!code || seen.has(code.toUpperCase())) continue;
    seen.add(code.toUpperCase());
    const posterFromDb = getProductPoster(
      undefined,
      product.posterUrl,
      product.posterCacheKey || product.updatedAt || product.posterUrl,
    );
    const posterKey = normalizePosterKey(code) || code;
    tiles.push({
      key: code,
      aliases: [],
      name: product.productName || code,
      subtitle: group,
      gradient: ['#0B1F3A', '#153456'],
      icon: 'book-outline',
      productCode: code,
      productName: product.productName || code,
      assigned: true,
      productGroup: group,
      image: posterFromDb ?? getProductPoster(posterKey),
    });
  }
  return tiles;
}

function productHaystack(code?: string, name?: string): string {
  return `${code || ''} ${name || ''}`.toLowerCase().replace(/[_-]+/g, ' ');
}

function normalizeAliasCode(alias: string): string {
  return String(alias || '')
    .toUpperCase()
    .trim()
    .replace(/\+/g, 'PLUS')
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

// Alias codes/phrases never change at runtime - precompute once instead of
// re-running the regex pipeline for every row × entry × alias lookup.
type PreparedAliases = {
  codes: string[];
  compactCodes: string[];
  phrases: string[];
};

const preparedAliasesByKey = new Map<string, PreparedAliases>();

function preparedAliases(entry: PlatformProductCatalogEntry): PreparedAliases {
  let prepared = preparedAliasesByKey.get(entry.key);
  if (prepared) return prepared;
  const codes = entry.aliases.map(normalizeAliasCode).filter(Boolean);
  prepared = {
    codes,
    compactCodes: codes.map((c) => c.replace(/_/g, '')),
    phrases: entry.aliases
      .map((alias) => String(alias).replace(/[_-]+/g, ' ').trim().toLowerCase())
      .filter((phrase) => phrase.includes(' ') || phrase.length >= 12),
  };
  preparedAliasesByKey.set(entry.key, prepared);
  return prepared;
}

function entryMatchesProduct(
  code: string | undefined,
  name: string | undefined,
  entry: PlatformProductCatalogEntry,
): boolean {
  const normalized = normalizeProductCode(code);
  if (!normalized && !String(name || '').trim()) return false;

  const prepared = preparedAliases(entry);
  if (normalized) {
    if (prepared.codes.includes(normalized)) return true;
    const compact = normalized.replace(/_/g, '');
    if (prepared.compactCodes.includes(compact)) return true;
  }

  if (prepared.phrases.length) {
    const hay = productHaystack(code, name);
    for (const phrase of prepared.phrases) {
      if (hay.includes(phrase)) return true;
    }
  }
  return false;
}

// Catalog matching is called for every content row during filtering/sorting -
// memoize since the same (code, name) pairs repeat thousands of times per pass.
const matchPlatformProductCache = new Map<string, PlatformProductCatalogEntry | null>();
const MATCH_CACHE_MAX = 2000;

export function matchPlatformProduct(code?: string, name?: string): PlatformProductCatalogEntry | null {
  const cacheKey = `${code || ''}\u0000${name || ''}`;
  const cached = matchPlatformProductCache.get(cacheKey);
  if (cached !== undefined) return cached;

  let best: PlatformProductCatalogEntry | null = null;
  let bestLen = 0;
  for (const entry of PLATFORM_PRODUCT_CATALOG) {
    if (!entryMatchesProduct(code, name, entry)) continue;
    const label = entry.name || entry.key;
    if (label.length >= bestLen) {
      best = entry;
      bestLen = label.length;
    }
  }

  if (matchPlatformProductCache.size >= MATCH_CACHE_MAX) matchPlatformProductCache.clear();
  matchPlatformProductCache.set(cacheKey, best);
  return best;
}

const CATALOG_CANONICAL_CODES: Record<string, string> = {
  eel: 'EEL',
  iit_prime: 'IIT_PRIME',
  iit_risers: 'IIT_RISERS',
  iit_winners: 'IIT_WINNERS',
  abacus: 'ABACUS',
  brain_bytes: 'BRAIN_BYTES',
  vedic_math: 'VEDIC_MATH',
  financial_literacy: 'FINANCIAL_LITERACY',
  reasoning_aptitude: 'REASONING_APTITUDE',
};

function normalizeProductCode(code?: string): string {
  return String(code || '')
    .toUpperCase()
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Z0-9_]/g, '');
}

function catalogGroupKey(code?: string, name?: string): string {
  const catalog = matchPlatformProduct(code, name);
  if (catalog) return `catalog:${catalog.key}`;
  const normalized = normalizeProductCode(code);
  if (normalized) return `code:${normalized}`;
  return `name:${String(name || '').trim().toLowerCase()}`;
}

function assignmentScore(product: {
  productCode: string;
  productName?: string;
  posterUrl?: string;
  posterCacheKey?: string;
}): number {
  const code = normalizeProductCode(product.productCode);
  const catalog = matchPlatformProduct(code, product.productName);
  let score = 0;
  if (catalog) {
    const canonical = CATALOG_CANONICAL_CODES[catalog.key];
    if (canonical && code === normalizeProductCode(canonical)) score += 1000;
    if (code.startsWith('IIT_')) score += 100;
  }
  if (product.posterUrl) score += 10;
  return score;
}

export function dedupeLicensedProductsByCatalog<T extends { productCode: string; productName?: string; posterUrl?: string; posterCacheKey?: string }>(
  rows: T[],
): T[] {
  const byCode = new Map<string, T>();
  for (const row of rows) {
    const code = normalizeProductCode(row.productCode);
    if (!code) continue;
    const existing = byCode.get(code);
    if (!existing || assignmentScore(row) > assignmentScore(existing)) {
      byCode.set(code, { ...row, productCode: code } as T);
    }
  }

  const grouped = new Map<string, T>();
  for (const row of byCode.values()) {
    const catalog = matchPlatformProduct(row.productCode, row.productName);
    const key = catalog ? `catalog:${catalog.key}` : catalogGroupKey(row.productCode, row.productName);
    const canonicalCode = catalog ? CATALOG_CANONICAL_CODES[catalog.key] || row.productCode : row.productCode;
    const candidate = {
      ...row,
      productCode: canonicalCode,
      productName: catalog?.name || row.productName,
    } as T;
    const prev = grouped.get(key);
    if (!prev || assignmentScore(candidate) > assignmentScore(prev)) {
      grouped.set(key, candidate);
    }
  }
  return [...grouped.values()];
}

/** True when two codes refer to the same catalog program (FLE ↔ FINANCIAL_LITERACY). */
export function productCodesMatchCatalog(
  codeA?: string,
  codeB?: string,
  nameB?: string,
  nameA?: string,
): boolean {
  const a = normalizeProductCode(codeA);
  const b = normalizeProductCode(codeB);
  if (!a || !b) return false;
  if (a === b) return true;
  const catalogA = matchPlatformProduct(a, nameA);
  const catalogB = matchPlatformProduct(b, nameB);
  if (catalogA && catalogB) return catalogA.key === catalogB.key;
  return false;
}

export function findProductGroupByCatalogCode<T extends { code: string; label?: string }>(
  productCode: string | undefined,
  groups: T[],
  productName?: string,
): T | null {
  const code = String(productCode || '').trim();
  if (!code || !groups.length) return null;
  const exact = groups.find((g) => g.code === code);
  if (exact) return exact;
  return (
    groups.find((g) => productCodesMatchCatalog(code, g.code, g.label || productName)) ?? null
  );
}

export function resolveProductGroupCatalogCode(
  productCode: string | undefined,
  groups: { code: string; label?: string }[],
  productName?: string,
): string | null {
  const hit = findProductGroupByCatalogCode(productCode, groups, productName);
  if (hit) return hit.code;
  const trimmed = String(productCode || '').trim();
  return trimmed || null;
}

/** One rail tile per catalog program - safety net after tile mapping. */
export function dedupeDashboardTilesByCatalog<
  T extends { key: string; name: string; image?: ImageSourcePropType; assigned?: boolean },
>(tiles: T[]): T[] {
  const grouped = new Map<string, T>();
  for (const tile of tiles) {
    const groupKey = catalogGroupKey(tile.key, tile.name);
    const prev = grouped.get(groupKey);
    if (!prev) {
      grouped.set(groupKey, tile);
      continue;
    }
    if (!prev.image && tile.image) grouped.set(groupKey, tile);
  }
  return [...grouped.values()];
}

export const CENTURY_SKILLS_LABEL = 'Viswam - SAP';
export const CENTURY_SKILLS_SUBTITLE = 'Programs not yet licensed for your school';

export type DashboardProgramTiles = {
  myPrograms: DashboardProgramTile[];
  allPrograms: DashboardProgramTile[];
  unsubscribedPrograms: DashboardProgramTile[];
  vocationalCourses: DashboardProgramTile[];
  edutalks: DashboardProgramTile[];
};

export function buildDashboardProgramTiles(
  assigned: Array<{
    productCode: string;
    productName: string;
    structureType?: string;
    posterUrl?: string;
    posterCacheKey?: string;
    productGroup?: string;
  }>,
  options?: {
    includeAbacus?: boolean;
    assignedOnly?: boolean;
    /** Active products from API — required to hide deleted/inactive catalog tiles. */
    activeCatalogProducts?: CatalogProductBrief[] | null;
  },
): DashboardProgramTiles {
  const catalog = options?.activeCatalogProducts;
  const uniqueAssigned = dedupeLicensedProductsByCatalog(
    withLmsAbacusProductAssignments(assigned, options?.includeAbacus),
  ).filter((product) => options?.assignedOnly || !isOpenAccessAssigned(product, catalog));

  const vocationalCourses = options?.assignedOnly ? [] : buildOpenAccessGroupTiles(catalog, 'Vocational Courses');
  const edutalks = options?.assignedOnly ? [] : buildOpenAccessGroupTiles(catalog, 'Edutalks');

  const myPrograms: DashboardProgramTile[] = dedupeDashboardTilesByCatalog(
    uniqueAssigned.map((product) => {
    const matched = matchPlatformProduct(product.productCode, product.productName);
    const cacheKey = product.posterCacheKey || product.posterUrl;
    const posterFromDb = getProductPoster(undefined, product.posterUrl, cacheKey);
    if (matched) {
      return {
        ...matched,
        key: matched.key,
        productCode: product.productCode,
        productName: matched.name,
        assigned: true,
        structureType: product.structureType,
        image: posterFromDb ?? getProductPoster(matched.key),
      };
    }
    const posterKey = normalizePosterKey(product.productCode) || product.productCode;
    return {
      key: product.productCode,
      aliases: [],
      name: product.productName,
      subtitle:
        product.productGroup ||
        (product.structureType === 'level_based' ? 'Level-based program' : 'Class-based program'),
      gradient: ['#0B1F3A', '#153456'] as [string, string],
      icon: 'book-outline' as const,
      productCode: product.productCode,
      productName: product.productName,
      assigned: true,
      structureType: product.structureType,
      productGroup: product.productGroup,
      image: posterFromDb ?? getProductPoster(posterKey),
    };
  }),
  );

  const assignedKeys = new Set(
    uniqueAssigned.map((p) => matchPlatformProduct(p.productCode, p.productName)?.key || p.productCode),
  );

  const activeCatalog = catalog;
  // Until the live catalog arrives, skip the static lineup so deleted products
  // never flash under “21st Century Skills”.
  if (options?.assignedOnly || activeCatalog == null) {
    return { myPrograms, allPrograms: [], unsubscribedPrograms: [], vocationalCourses, edutalks };
  }

  const activeByCatalogKey = new Map<
    string,
    { productCode: string; productName?: string; posterUrl?: string; posterCacheKey?: string }
  >();
  const activeKeys = new Set<string>();
  for (const product of activeCatalog) {
    const catalog = matchPlatformProduct(product.productCode, product.productName);
    if (!catalog) continue;
    activeKeys.add(catalog.key);
    const prev = activeByCatalogKey.get(catalog.key);
    // Prefer the row that actually has a Super Admin poster upload.
    if (!prev || (!prev.posterUrl && product.posterUrl)) {
      activeByCatalogKey.set(catalog.key, {
        productCode: product.productCode,
        productName: product.productName,
        posterUrl: product.posterUrl,
        posterCacheKey: product.posterCacheKey || product.updatedAt || product.posterUrl,
      });
    }
  }

  const allPrograms: DashboardProgramTile[] = PLATFORM_PRODUCT_CATALOG.filter((entry) =>
    activeKeys.has(entry.key),
  ).map((entry) => {
    const match = uniqueAssigned.find(
      (p) => matchPlatformProduct(p.productCode, p.productName)?.key === entry.key,
    );
    const catalogProduct = activeByCatalogKey.get(entry.key);
    const posterFromDb = getProductPoster(
      undefined,
      match?.posterUrl || catalogProduct?.posterUrl,
      match?.posterCacheKey ||
        catalogProduct?.posterCacheKey ||
        match?.posterUrl ||
        catalogProduct?.posterUrl,
    );
    return {
      ...entry,
      productCode: match?.productCode || catalogProduct?.productCode,
      productName: match?.productName || catalogProduct?.productName,
      assigned: assignedKeys.has(entry.key),
      structureType: match?.structureType,
      image: posterFromDb ?? getProductPoster(entry.key),
    };
  });

  // Active catalog products outside the static lineup still appear as locked tiles.
  const coveredKeys = new Set(allPrograms.map((tile) => tile.key));
  for (const product of activeCatalog) {
    const catalog = matchPlatformProduct(product.productCode, product.productName);
    if (catalog) continue;
    if (looksLikeOpenAccessCatalogRow(product)) continue;
    const key = String(product.productCode || '').trim();
    if (!key || coveredKeys.has(key)) continue;
    const isAssigned = uniqueAssigned.some(
      (p) => String(p.productCode || '').trim().toLowerCase() === key.toLowerCase(),
    );
    if (isAssigned) continue;
    coveredKeys.add(key);
    const posterFromDb = getProductPoster(
      undefined,
      product.posterUrl,
      product.posterCacheKey || product.updatedAt || product.posterUrl,
    );
    allPrograms.push({
      key,
      aliases: [],
      name: product.productName || key,
      subtitle: 'Program available for licensing',
      gradient: ['#0B1F3A', '#153456'],
      icon: 'book-outline',
      productCode: product.productCode,
      productName: product.productName,
      assigned: false,
      image: posterFromDb ?? getProductPoster(key),
    });
  }

  const unsubscribedPrograms = allPrograms.filter((entry) => !entry.assigned);

  return { myPrograms, allPrograms, unsubscribedPrograms, vocationalCourses, edutalks };
}
