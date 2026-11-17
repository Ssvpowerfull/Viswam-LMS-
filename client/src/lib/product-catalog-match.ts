import { normalizeProductCode } from "@/lib/products";

type CatalogEntry = {
  key: string;
  canonicalCode: string;
  aliases: string[];
  name: string;
};

/** Keep in sync with mobile `product-catalog.ts` and backend `productCatalogMatch.js`. */
export const PLATFORM_CATALOG_MATCH: CatalogEntry[] = [
  {
    key: "eel",
    canonicalCode: "EEL",
    aliases: ["eel", "experiential english", "english learning"],
    name: "EEL",
  },
  {
    key: "iit_prime",
    canonicalCode: "IIT_PRIME",
    aliases: ["iit prime", "iit_prime", "iitprime", "prime+", "prime", "competency oriented"],
    name: "IIT Prime",
  },
  {
    key: "iit_risers",
    canonicalCode: "IIT_RISERS",
    aliases: ["iit risers", "iit_risers", "iitrisers", "risers+", "risers", "concept oriented"],
    name: "IIT Risers",
  },
  {
    key: "iit_winners",
    canonicalCode: "IIT_WINNERS",
    aliases: ["iit winners", "iit_winners", "iitwinners", "winners+", "winners", "competitive oriented"],
    name: "IIT Winners",
  },
  {
    key: "cba",
    canonicalCode: "CBA",
    aliases: ["cba"],
    name: "CBA",
  },
  {
    key: "abacus",
    canonicalCode: "ABACUS",
    aliases: ["abacus", "abacus_level", "abacus level"],
    name: "Abacus",
  },
  {
    key: "vedic_math",
    canonicalCode: "VEDIC_MATH",
    aliases: ["vedic math", "vedic_math", "vedic", "vedicmath"],
    name: "Vedic Math",
  },
  {
    key: "brain_bytes",
    canonicalCode: "BRAIN_BYTES",
    aliases: ["brain bytes", "brain_bytes", "brainbytes", "ab"],
    name: "Brain Bytes",
  },
  {
    key: "financial_literacy",
    canonicalCode: "FINANCIAL_LITERACY",
    aliases: [
      "fle",
      "financial literacy",
      "entrepreneurship",
      "financial_literacy",
      "financial_literacy__entrepreneur",
    ],
    name: "Financial Literacy & Entrepreneurship",
  },
  {
    key: "reasoning_aptitude",
    canonicalCode: "REASONING_APTITUDE",
    aliases: ["reasoning", "aptitude", "reasoning & aptitude"],
    name: "Reasoning & Aptitude",
  },
];

function haystack(code?: string, name?: string): string {
  return `${code || ""} ${name || ""}`.toLowerCase().replace(/[_-]+/g, " ");
}

function normalizeAliasCode(alias: string): string {
  return String(alias || "")
    .toUpperCase()
    .trim()
    .replace(/\+/g, "PLUS")
    .replace(/\s+/g, "_")
    .replace(/[^A-Z0-9_]/g, "");
}

/** Exact code match — avoids RISERS_1_0 being swallowed by the "risers" alias. */
function codeMatchesAlias(normalizedCode: string, alias: string): boolean {
  const aliasCode = normalizeAliasCode(alias);
  if (!aliasCode || !normalizedCode) return false;
  if (normalizedCode === aliasCode) return true;
  const compact = (s: string) => s.replace(/_/g, "");
  return compact(normalizedCode) === compact(aliasCode);
}

function entryMatchesProduct(code: string | undefined, name: string | undefined, entry: CatalogEntry): boolean {
  const normalized = normalizeProductCode(code);
  if (!normalized && !String(name || "").trim()) return false;

  for (const alias of entry.aliases) {
    if (codeMatchesAlias(normalized, alias)) return true;
  }

  const hay = haystack(code, name);
  for (const alias of entry.aliases) {
    const phrase = String(alias).replace(/[_-]+/g, " ").trim().toLowerCase();
    if (!phrase.includes(" ") && phrase.length < 12) continue;
    if (hay.includes(phrase)) return true;
  }
  return false;
}

/** Match licensed product to a catalog program (strict — versioned lines stay separate). */
export function matchPlatformProductCatalog(code?: string, name?: string): CatalogEntry | null {
  let best: CatalogEntry | null = null;
  let bestLen = 0;
  for (const entry of PLATFORM_CATALOG_MATCH) {
    if (!entryMatchesProduct(code, name, entry)) continue;
    const label = entry.name || entry.key;
    if (label.length >= bestLen) {
      best = entry;
      bestLen = label.length;
    }
  }
  return best;
}

export function catalogGroupKey(code?: string, name?: string): string {
  const catalog = matchPlatformProductCatalog(code, name);
  if (catalog) return `catalog:${catalog.key}`;
  const normalized = normalizeProductCode(code);
  if (normalized) return `code:${normalized}`;
  return `name:${String(name || "").trim().toLowerCase()}`;
}

export type LicensedProductRef = {
  productCode: string;
  productName: string;
  sortOrder?: number;
  posterUrl?: string;
  updatedAt?: string;
  structureType?: string;
};

function assignmentScore(product: LicensedProductRef): number {
  const code = normalizeProductCode(product.productCode);
  const catalog = matchPlatformProductCatalog(code, product.productName);
  let score = 0;
  if (catalog) {
    if (code === normalizeProductCode(catalog.canonicalCode)) score += 1000;
    if (code.startsWith("IIT_")) score += 100;
  }
  if (product.posterUrl) score += 10;
  return score;
}

/** One tile per catalog program — merges RISERS + IIT_RISERS, WINNERS + IIT_WINNERS, etc. */
export function dedupeLicensedProductsByCatalog<T extends LicensedProductRef>(rows: T[]): T[] {
  const byCode = new Map<string, T>();
  for (const row of rows) {
    const code = normalizeProductCode(row.productCode);
    if (!code) continue;
    const existing = byCode.get(code);
    if (!existing || assignmentScore(row) > assignmentScore(existing)) {
      byCode.set(code, { ...row, productCode: code });
    }
  }

  const grouped = new Map<string, T>();
  for (const row of byCode.values()) {
    const catalog = matchPlatformProductCatalog(row.productCode, row.productName);
    const key = catalog ? `catalog:${catalog.key}` : catalogGroupKey(row.productCode, row.productName);
    const canonicalCode = catalog?.canonicalCode || row.productCode;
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

/** One rail tile per catalog program — safety net after tile mapping. */
export function dedupeDashboardTilesByCatalog<
  T extends { key: string; name: string; image?: string; fallbackImage?: string },
>(tiles: T[]): T[] {
  const grouped = new Map<string, T>();
  for (const tile of tiles) {
    const groupKey = catalogGroupKey(tile.key, tile.name);
    const prev = grouped.get(groupKey);
    if (!prev) {
      grouped.set(groupKey, tile);
      continue;
    }
    const prevHasUpload = Boolean(prev.image && prev.image !== prev.fallbackImage);
    const nextHasUpload = Boolean(tile.image && tile.image !== tile.fallbackImage);
    if (!prevHasUpload && nextHasUpload) {
      grouped.set(groupKey, tile);
    } else if (!prev.image && tile.image) {
      grouped.set(groupKey, tile);
    }
  }
  return [...grouped.values()];
}

export function resolveCatalogDisplayName(code?: string, name?: string): string {
  const catalog = matchPlatformProductCatalog(code, name);
  if (catalog) return catalog.name;
  return String(name || code || "").trim();
}

/** True when two codes refer to the same catalog program (WINNERS ↔ IIT_WINNERS). */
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
  const catalogA = matchPlatformProductCatalog(a, nameA);
  const catalogB = matchPlatformProductCatalog(b, nameB);
  if (catalogA && catalogB) return catalogA.key === catalogB.key;
  return false;
}

/** Resolve a home / URL product code to a browse group (exact code or catalog alias). */
export function findProductGroupByCatalogCode<T extends { code: string; label?: string }>(
  productCode: string | undefined,
  groups: T[],
  productName?: string,
): T | null {
  const code = String(productCode || "").trim();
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
  const trimmed = String(productCode || "").trim();
  return trimmed || null;
}
