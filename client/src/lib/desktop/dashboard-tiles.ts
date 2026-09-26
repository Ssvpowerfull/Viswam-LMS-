import {
  BookOpen,
  Languages,
  Rocket,
  TrendingUp,
  Trophy,
  Wallet,
  Puzzle,
  GraduationCap,
  type LucideIcon,
} from "lucide-react";
import type { DashTile } from "@/components/desktop/StreamingDashboardShell";
import { resolveProductPosterUrl } from "@/lib/media-url";
import {
  withLmsAbacusAssignedProducts,
} from "@/lib/abacus-product";
import {
  dedupeLicensedProductsByCatalog,
  dedupeDashboardTilesByCatalog,
  matchPlatformProductCatalog,
} from "@/lib/product-catalog-match";
import { isOpenAccessProduct, isOpenAccessProductGroup, normalizeProductGroup } from "@/lib/product-groups";
import type { OpenAccessProductGroup } from "@/lib/product-groups";

type CatalogEntry = {
  key: string;
  aliases: string[];
  name: string;
  subtitle: string;
  gradient: string;
  icon: LucideIcon;
  /** Optional product poster (served from /public/products). Falls back to gradient+icon. */
  image?: string;
};

const grad = (a: string, b: string) => `linear-gradient(135deg, ${a} 0%, ${b} 100%)`;

/** Poster artwork served statically. Drop a file here and it appears automatically. */
const poster = (key: string) => `/products/${key}.png`;

function normalizePosterKey(key?: string): string {
  return String(key || "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

function staticPosterForProduct(code?: string, name?: string): string | undefined {
  const fromCode = normalizePosterKey(code);
  if (fromCode) return poster(fromCode);
  const fromName = normalizePosterKey(name);
  return fromName ? poster(fromName) : undefined;
}

export const PLATFORM_PRODUCT_CATALOG: CatalogEntry[] = [
  {
    key: "eel",
    aliases: ["eel", "experiential english", "english learning"],
    name: "EEL",
    subtitle: "Experiential English Learning",
    gradient: grad("#4c1d95", "#7c3aed"),
    icon: Languages,
    image: poster("eel"),
  },
  {
    key: "iit_prime",
    aliases: ["iit prime", "iit_prime", "iitprime", "prime+", "prime", "competency oriented"],
    name: "IIT Prime",
    subtitle: "Competency oriented program",
    gradient: grad("#0B1F3A", "#1e4a7a"),
    icon: Rocket,
    image: poster("iit_prime"),
  },
  {
    key: "iit_risers",
    aliases: ["iit risers", "iit_risers", "iitrisers", "risers+", "risers", "concept oriented"],
    name: "IIT Risers",
    subtitle: "Concept oriented program",
    gradient: grad("#134e4a", "#0d9488"),
    icon: TrendingUp,
    image: poster("iit_risers"),
  },
  {
    key: "iit_winners",
    aliases: ["iit winners", "iit_winners", "iitwinners", "winners+", "winners", "competitive oriented"],
    name: "IIT Winners",
    subtitle: "Competitive oriented program",
    gradient: grad("#78350f", "#D4AF37"),
    icon: Trophy,
    image: poster("iit_winners"),
  },
  {
    key: "abacus",
    aliases: ["abacus", "abacus_level", "abacus level"],
    name: "Abacus",
    subtitle: "Enhanced skill features",
    gradient: grad("#0B1F3A", "#2563eb"),
    icon: GraduationCap,
    image: poster("abacus"),
  },
  {
    key: "vedic_math",
    aliases: ["vedic math", "vedic_math", "vedic", "vedicmath"],
    name: "Vedic Math",
    subtitle: "Holistic math development",
    gradient: grad("#1e3a5f", "#0369a1"),
    icon: Puzzle,
    image: poster("vedic_math"),
  },
  {
    key: "brain_bytes",
    aliases: ["brain bytes", "brain_bytes", "brainbytes", "ab"],
    name: "Brain Bytes",
    subtitle: "Short learning bytes & activities",
    gradient: grad("#1e3a5f", "#7c3aed"),
    icon: BookOpen,
    image: poster("brain_bytes"),
  },
  {
    key: "financial_literacy",
    aliases: ["fle", "financial literacy", "entrepreneurship", "financial_literacy"],
    name: "Financial Literacy & Entrepreneurship",
    subtitle: "Money skills & entrepreneurship",
    gradient: grad("#1e3a5f", "#0369a1"),
    icon: Wallet,
    image: poster("financial_literacy"),
  },
  {
    key: "reasoning_aptitude",
    aliases: ["reasoning", "aptitude", "reasoning & aptitude"],
    name: "Reasoning & Aptitude",
    subtitle: "Logic, problem solving & tests",
    gradient: grad("#581c87", "#9333ea"),
    icon: Puzzle,
    image: poster("reasoning_aptitude"),
  },
];

export function matchPlatformProduct(code?: string, name?: string): CatalogEntry | null {
  const hit = matchPlatformProductCatalog(code, name);
  if (!hit) return null;
  return PLATFORM_PRODUCT_CATALOG.find((entry) => entry.key === hit.key) ?? null;
}

export type AssignedProduct = {
  productCode: string;
  productName: string;
  structureType?: string;
  posterUrl?: string;
  posterCacheKey?: string;
  productGroup?: string;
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
  const code = String(product.productCode || "").trim().toUpperCase();
  if (!code || !catalog?.length) return false;
  return catalog.some(
    (row) =>
      looksLikeOpenAccessCatalogRow(row) &&
      String(row.productCode || "").trim().toUpperCase() === code,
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
  return group === "Vocational Courses" || group === "Edutalks";
}

function buildOpenAccessGroupTiles(
  catalog: CatalogProductBrief[] | null | undefined,
  group: OpenAccessProductGroup,
  onPress?: (productCode?: string) => void,
): DashTile[] {
  if (!catalog?.length) return [];
  const tiles: DashTile[] = [];
  const seen = new Set<string>();
  for (const product of catalog) {
    if (!looksLikeOpenAccessCatalogRow(product)) continue;
    const resolvedGroup =
      normalizeProductGroup(product.productGroup) ||
      normalizeProductGroup(product.productName) ||
      normalizeProductGroup(product.productCode);
    if (resolvedGroup !== group) continue;
    const code = String(product.productCode || "").trim();
    if (!code || seen.has(code.toUpperCase())) continue;
    seen.add(code.toUpperCase());
    const posterFromDb = resolveProductPosterUrl(
      product.posterUrl,
      product.posterCacheKey || product.updatedAt || product.posterUrl,
    );
    const staticPoster = staticPosterForProduct(product.productCode, product.productName);
    tiles.push({
      key: code,
      name: product.productName || code,
      subtitle: group,
      gradient: grad("#0B1F3A", "#153456"),
      icon: BookOpen,
      image: posterFromDb || staticPoster,
      fallbackImage: posterFromDb && staticPoster ? staticPoster : undefined,
      onPress: () => onPress?.(code),
    });
  }
  return tiles;
}

export const CENTURY_SKILLS_LABEL = "Viswam - SAP";
export const CENTURY_SKILLS_SUBTITLE = "Programs not yet licensed for your school";

export type DashboardProgramTiles = {
  myPrograms: DashTile[];
  allPrograms: DashTile[];
  unsubscribedPrograms: DashTile[];
  vocationalCourses: DashTile[];
  edutalks: DashTile[];
};

export function buildDashboardProgramTiles(
  assigned: AssignedProduct[],
  onPress?: (productCode?: string) => void,
  options?: {
    includeCatalog?: boolean;
    assignedOnly?: boolean;
    includeAbacus?: boolean;
    /** Active products from API — required to hide deleted/inactive catalog tiles. */
    activeCatalogProducts?: CatalogProductBrief[] | null;
  },
): DashboardProgramTiles {
  const catalog = options?.activeCatalogProducts;
  const uniqueAssigned = dedupeLicensedProductsByCatalog(
    withLmsAbacusAssignedProducts(assigned, options?.includeAbacus),
  ).filter((product) => options?.assignedOnly || !isOpenAccessAssigned(product, catalog));

  const vocationalCourses = options?.assignedOnly ? [] : buildOpenAccessGroupTiles(catalog, "Vocational Courses", onPress);
  const edutalks = options?.assignedOnly ? [] : buildOpenAccessGroupTiles(catalog, "Edutalks", onPress);

  const myPrograms: DashTile[] = dedupeDashboardTilesByCatalog(
    uniqueAssigned.map((product) => {
    const matched = matchPlatformProduct(product.productCode, product.productName);
    const posterFromDb = resolveProductPosterUrl(
      product.posterUrl,
      product.posterCacheKey || product.posterUrl,
    );
    if (matched) {
      const staticPoster = matched.image || staticPosterForProduct(product.productCode, product.productName);
      return {
        key: matched.key,
        name: matched.name,
        subtitle: matched.subtitle,
        gradient: matched.gradient,
        icon: matched.icon,
        image: posterFromDb || staticPoster,
        fallbackImage: posterFromDb && staticPoster ? staticPoster : undefined,
        onPress: () => onPress?.(product.productCode),
      };
    }
    const staticPoster = staticPosterForProduct(product.productCode, product.productName);
    return {
      key: product.productCode,
      name: product.productName,
      subtitle:
        product.productGroup ||
        (product.structureType === "level_based" ? "Level-based program" : "Class-based program"),
      gradient: grad("#0B1F3A", "#153456"),
      icon: BookOpen,
      image: posterFromDb || staticPoster,
      fallbackImage: posterFromDb && staticPoster ? staticPoster : undefined,
      onPress: () => onPress?.(product.productCode),
    };
  }),
  );

  if (options?.assignedOnly || options?.includeCatalog === false) {
    return { myPrograms, allPrograms: [], unsubscribedPrograms: [], vocationalCourses, edutalks };
  }

  const activeCatalog = catalog;
  // Until the live catalog arrives, skip the static lineup so deleted products
  // never flash under “21st Century Skills”.
  if (activeCatalog == null) {
    return { myPrograms, allPrograms: [], unsubscribedPrograms: [], vocationalCourses, edutalks };
  }

  const assignedKeys = new Set(
    uniqueAssigned.map((p) => matchPlatformProduct(p.productCode, p.productName)?.key || p.productCode),
  );

  const activeKeys = new Set<string>();
  const activeByCatalogKey = new Map<
    string,
    { productCode: string; productName?: string; posterUrl?: string; posterCacheKey?: string }
  >();
  for (const product of activeCatalog) {
    const catalog = matchPlatformProduct(product.productCode, product.productName);
    if (!catalog) continue;
    activeKeys.add(catalog.key);
    const prev = activeByCatalogKey.get(catalog.key);
    if (!prev || (!prev.posterUrl && product.posterUrl)) {
      activeByCatalogKey.set(catalog.key, {
        productCode: product.productCode,
        productName: product.productName,
        posterUrl: product.posterUrl,
        posterCacheKey: product.posterCacheKey || product.updatedAt || product.posterUrl,
      });
    }
  }

  const allPrograms: DashTile[] = PLATFORM_PRODUCT_CATALOG.filter((entry) =>
    activeKeys.has(entry.key),
  ).map((entry) => {
    const match = uniqueAssigned.find(
      (p) => matchPlatformProduct(p.productCode, p.productName)?.key === entry.key,
    );
    const isAssigned = assignedKeys.has(entry.key);
    const catalogProduct = activeByCatalogKey.get(entry.key);
    const posterFromDb = resolveProductPosterUrl(
      match?.posterUrl || catalogProduct?.posterUrl,
      match?.posterCacheKey ||
        catalogProduct?.posterCacheKey ||
        match?.posterUrl ||
        catalogProduct?.posterUrl,
    );
    const staticPoster = entry.image || staticPosterForProduct(entry.key, entry.name);
    return {
      key: entry.key,
      name: entry.name,
      subtitle: entry.subtitle,
      gradient: entry.gradient,
      icon: entry.icon,
      image: posterFromDb || staticPoster,
      fallbackImage: posterFromDb && staticPoster ? staticPoster : undefined,
      locked: !isAssigned,
      onPress: isAssigned ? () => onPress?.(match?.productCode) : undefined,
    };
  });

  // Active catalog products that aren't in the static visual lineup still appear as locked tiles.
  const coveredKeys = new Set(allPrograms.map((tile) => tile.key));
  for (const product of activeCatalog) {
    const catalog = matchPlatformProduct(product.productCode, product.productName);
    if (catalog) continue;
    if (looksLikeOpenAccessCatalogRow(product)) continue;
    const key = String(product.productCode || "").trim();
    if (!key || coveredKeys.has(key)) continue;
    const isAssigned = uniqueAssigned.some(
      (p) =>
        String(p.productCode || "").trim().toLowerCase() === key.toLowerCase() ||
        String(p.productCode || "").trim() === key,
    );
    if (isAssigned) continue;
    coveredKeys.add(key);
    const posterFromDb = resolveProductPosterUrl(
      product.posterUrl,
      product.posterCacheKey || product.updatedAt || product.posterUrl,
    );
    const staticPoster = staticPosterForProduct(product.productCode, product.productName);
    allPrograms.push({
      key,
      name: product.productName || key,
      subtitle: "Program available for licensing",
      gradient: grad("#0B1F3A", "#153456"),
      icon: BookOpen,
      image: posterFromDb || staticPoster,
      fallbackImage: posterFromDb && staticPoster ? staticPoster : undefined,
      locked: true,
      onPress: undefined,
    });
  }

  const unsubscribedPrograms = allPrograms.filter((entry) => entry.locked);

  return { myPrograms, allPrograms, unsubscribedPrograms, vocationalCourses, edutalks };
}
