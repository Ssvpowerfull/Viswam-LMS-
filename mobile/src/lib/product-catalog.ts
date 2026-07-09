import type { ImageSourcePropType } from 'react-native';
import type { Ionicons } from '@expo/vector-icons';
import { getProductPoster, normalizePosterKey } from '@/src/lib/product-posters';

export type PlatformProductCatalogEntry = {
  key: string;
  aliases: string[];
  name: string;
  subtitle: string;
  gradient: [string, string];
  icon: keyof typeof Ionicons.glyphMap;
};

/** Canonical SkillHour product lineup — used for dashboard rails and banners. */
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
    key: 'financial_literacy',
    aliases: ['financial literacy', 'entrepreneurship', 'financial_literacy'],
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
  /** Optional bundled poster artwork; falls back to gradient + icon. */
  image?: ImageSourcePropType;
};

function productHaystack(code?: string, name?: string): string {
  return `${code || ''} ${name || ''}`.toLowerCase().replace(/[_-]+/g, ' ');
}

export function matchPlatformProduct(code?: string, name?: string): PlatformProductCatalogEntry | null {
  const hay = productHaystack(code, name);
  if (!hay.trim()) return null;
  return (
    PLATFORM_PRODUCT_CATALOG.find((entry) =>
      entry.aliases.some((alias) => hay.includes(alias.replace(/[_-]+/g, ' '))),
    ) ?? null
  );
}

export const CENTURY_SKILLS_LABEL = '21st Century Skills';
export const CENTURY_SKILLS_SUBTITLE = 'Programs not yet licensed for your school';

export function buildDashboardProgramTiles(
  assigned: Array<{
    productCode: string;
    productName: string;
    structureType?: string;
    posterUrl?: string;
    posterCacheKey?: string;
  }>,
): { myPrograms: DashboardProgramTile[]; allPrograms: DashboardProgramTile[]; unsubscribedPrograms: DashboardProgramTile[] } {
  const myPrograms: DashboardProgramTile[] = assigned.map((product) => {
    const catalog = matchPlatformProduct(product.productCode, product.productName);
    const cacheKey = product.posterCacheKey || product.posterUrl;
    const posterFromDb = getProductPoster(undefined, product.posterUrl, cacheKey);
    if (catalog) {
      return {
        ...catalog,
        key: product.productCode,
        productCode: product.productCode,
        productName: product.productName,
        assigned: true,
        structureType: product.structureType,
        image: posterFromDb ?? getProductPoster(catalog.key),
      };
    }
    const posterKey = normalizePosterKey(product.productCode) || product.productCode;
    return {
      key: product.productCode,
      aliases: [],
      name: product.productName,
      subtitle: product.structureType === 'level_based' ? 'Level-based program' : 'Class-based program',
      gradient: ['#0B1F3A', '#153456'],
      icon: 'book-outline',
      productCode: product.productCode,
      productName: product.productName,
      assigned: true,
      structureType: product.structureType,
      image: posterFromDb ?? getProductPoster(posterKey),
    };
  });

  const assignedKeys = new Set(
    assigned.map((p) => matchPlatformProduct(p.productCode, p.productName)?.key || p.productCode),
  );

  const allPrograms: DashboardProgramTile[] = PLATFORM_PRODUCT_CATALOG.map((entry) => {
    const match = assigned.find(
      (p) => matchPlatformProduct(p.productCode, p.productName)?.key === entry.key,
    );
    return {
      ...entry,
      productCode: match?.productCode,
      productName: match?.productName,
      assigned: assignedKeys.has(entry.key),
      structureType: match?.structureType,
      image: getProductPoster(entry.key),
    };
  });

  const unsubscribedPrograms = allPrograms.filter((entry) => !entry.assigned);

  return { myPrograms, allPrograms, unsubscribedPrograms };
}
