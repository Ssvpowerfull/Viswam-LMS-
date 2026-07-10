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
import type { DashSlide, DashTile } from "@/components/desktop/StreamingDashboardShell";
import { resolveProductPosterUrl } from "@/lib/media-url";
import {
  isAbacusProductRef,
  withLmsAbacusAssignedProducts,
} from "@/lib/abacus-product";
import {
  dedupeLicensedProductsByCatalog,
  dedupeDashboardTilesByCatalog,
  matchPlatformProductCatalog,
} from "@/lib/product-catalog-match";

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
};

export const CENTURY_SKILLS_LABEL = "21st Century Skills";
export const CENTURY_SKILLS_SUBTITLE = "Programs not yet licensed for your school";

export function buildDashboardProgramTiles(
  assigned: AssignedProduct[],
  onPress?: (productCode?: string) => void,
  options?: { includeCatalog?: boolean; includeAbacus?: boolean },
): { myPrograms: DashTile[]; allPrograms: DashTile[]; unsubscribedPrograms: DashTile[] } {
  const uniqueAssigned = dedupeLicensedProductsByCatalog(
    withLmsAbacusAssignedProducts(assigned, options?.includeAbacus),
  );

  const myPrograms: DashTile[] = dedupeDashboardTilesByCatalog(
    uniqueAssigned.map((product) => {
    const catalog = matchPlatformProduct(product.productCode, product.productName);
    const posterFromDb = resolveProductPosterUrl(
      product.posterUrl,
      product.posterCacheKey || product.posterUrl,
    );
    if (catalog) {
      const staticPoster = catalog.image || staticPosterForProduct(product.productCode, product.productName);
      return {
        key: catalog.key,
        name: catalog.name,
        subtitle: catalog.subtitle,
        gradient: catalog.gradient,
        icon: catalog.icon,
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
        product.structureType === "level_based" ? "Level-based program" : "Class-based program",
      gradient: grad("#0B1F3A", "#153456"),
      icon: BookOpen,
      image: posterFromDb || staticPoster,
      fallbackImage: posterFromDb && staticPoster ? staticPoster : undefined,
      onPress: () => onPress?.(product.productCode),
    };
  }),
  );

  if (options?.includeCatalog === false) {
    return { myPrograms, allPrograms: [], unsubscribedPrograms: [] };
  }

  const assignedKeys = new Set(
    uniqueAssigned.map((p) => matchPlatformProduct(p.productCode, p.productName)?.key || p.productCode),
  );

  const allPrograms: DashTile[] = PLATFORM_PRODUCT_CATALOG.map((entry) => {
    const match = uniqueAssigned.find(
      (p) => matchPlatformProduct(p.productCode, p.productName)?.key === entry.key,
    );
    const isAssigned = assignedKeys.has(entry.key);
    const posterFromAssigned = match
      ? resolveProductPosterUrl(
          match.posterUrl,
          match.posterCacheKey || match.posterUrl,
        )
      : undefined;
    return {
      key: entry.key,
      name: entry.name,
      subtitle: entry.subtitle,
      gradient: entry.gradient,
      icon: entry.icon,
      image: posterFromAssigned || entry.image,
      fallbackImage: posterFromAssigned ? entry.image : undefined,
      locked: !isAssigned,
      onPress: isAssigned ? () => onPress?.(match?.productCode) : undefined,
    };
  });

  const unsubscribedPrograms = allPrograms.filter(
    (entry) => entry.locked && !isAbacusProductRef(entry.key, entry.name),
  );

  return { myPrograms, allPrograms, unsubscribedPrograms };
}

export function buildWelcomeBannerSlides(
  myPrograms: DashTile[],
  onOpenBrowse: () => void,
  myClassesLabel = "My Programs",
): DashSlide[] {
  const welcome: DashSlide = {
    id: "welcome",
    title: "Discover ideas to success everyday",
    subtitle: "Stream lessons, download offline, and learn smarter — built for schools.",
    gradient: "linear-gradient(135deg, #0B1F3A 0%, #153456 50%, #1e4a7a 100%)",
    icon: GraduationCap,
    ctaLabel: `Open ${myClassesLabel}`,
    onCta: onOpenBrowse,
  };

  const featured: DashSlide[] = myPrograms.slice(0, 5).map((program) => ({
    id: program.key,
    eyebrow: "Featured program",
    title: program.name,
    subtitle: program.subtitle,
    gradient: program.gradient,
    icon: program.icon,
    ctaLabel: `Open ${myClassesLabel}`,
    onCta: program.onPress || onOpenBrowse,
  }));

  return [welcome, ...featured];
}
