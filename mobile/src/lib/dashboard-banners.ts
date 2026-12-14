import { loadFailed } from '@/src/lib/http-error';
import { apiFetch, unwrapApiData, API_BASE_URL, getToken } from '@/src/lib/api';
import { resolveMediaUrl } from '@/src/lib/media-url';
import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import type { WelcomeBannerSlide } from '@/src/components/dashboard/StreamingDashboardShell';
import type { DashboardProgramTile } from '@/src/lib/product-catalog';
import { productCodesMatchCatalog } from '@/src/lib/product-catalog';
import { MY_CLASSES_LABEL } from '@/src/lib/paths-navigation';

export type DashboardBannerCtaAction = 'open_paths' | 'open_product' | 'none';
export type DashboardBannerAudience = 'all' | 'admin' | 'teacher';

export type DashboardBanner = {
  id: string;
  title: string;
  subtitle: string;
  eyebrow?: string;
  ctaLabel?: string;
  ctaAction: DashboardBannerCtaAction;
  productCode?: string;
  /** Mobile app home carousel (2:1). */
  bannerImageUrl?: string;
  /** Desktop/EXE home carousel (16:4.5). Falls back to bannerImageUrl. */
  desktopBannerImageUrl?: string;
  gradientColors: string[];
  icon: keyof typeof import('@expo/vector-icons').Ionicons.glyphMap;
  sortOrder: number;
  isActive: boolean;
  audience: DashboardBannerAudience;
  includeFeaturedPrograms?: boolean;
};

export type DashboardBannerFeed = {
  banners: DashboardBanner[];
  includeFeaturedPrograms: boolean;
};

const BANNER_TTL_MS = 90_000;
let bannerMem: { at: number; data: DashboardBannerFeed | null } | null = null;
let bannerInflight: Promise<DashboardBannerFeed | null> | null = null;

export function getCachedDashboardBanners(): DashboardBannerFeed | null | undefined {
  if (!bannerMem) return undefined;
  if (Date.now() - bannerMem.at > BANNER_TTL_MS) return undefined;
  return bannerMem.data;
}

export function invalidateDashboardBannersCache(): void {
  bannerMem = null;
  bannerInflight = null;
}

export const BANNER_ICON_OPTIONS = [
  'school-outline',
  'play-circle-outline',
  'sparkles-outline',
  'trophy-outline',
  'book-outline',
  'rocket-outline',
  'bulb-outline',
  'language-outline',
  'trending-up-outline',
  'calculator-outline',
  'cash-outline',
  'extension-puzzle-outline',
] as const;

/** LinearGradient needs at least two stops. */
export type GradientStops = [string, string, ...string[]];

export const BANNER_GRADIENT_PRESETS: { label: string; colors: GradientStops }[] = [
  { label: 'Navy', colors: ['#0B1F3A', '#153456', '#1e4a7a'] },
  { label: 'Purple', colors: ['#1e3a5f', '#7c3aed'] },
  { label: 'Teal', colors: ['#0f766e', '#14b8a6'] },
  { label: 'Gold', colors: ['#78350f', '#d97706'] },
];

/** Recommended upload size for the mobile home carousel (2:1, object-contain). */
export const BANNER_IMAGE_RECOMMENDED_WIDTH = 1200;
export const BANNER_IMAGE_RECOMMENDED_HEIGHT = 600;
export const BANNER_IMAGE_SIZE_HINT = `${BANNER_IMAGE_RECOMMENDED_WIDTH} × ${BANNER_IMAGE_RECOMMENDED_HEIGHT} px (2:1)`;

/** Recommended upload size for the desktop/EXE home carousel (matches 16:4.5 slot). */
export const DESKTOP_BANNER_IMAGE_RECOMMENDED_WIDTH = 1600;
export const DESKTOP_BANNER_IMAGE_RECOMMENDED_HEIGHT = 450;
export const DESKTOP_BANNER_IMAGE_SIZE_HINT = `${DESKTOP_BANNER_IMAGE_RECOMMENDED_WIDTH} × ${DESKTOP_BANNER_IMAGE_RECOMMENDED_HEIGHT} px (16:4.5)`;

export function resolveBannerImageUrl(url?: string): string {
  if (!url?.trim()) return '';
  return resolveMediaUrl(url.trim());
}

export async function uploadDashboardBannerImage(
  uri: string,
  name: string,
  mimeType: string,
): Promise<{ ok: boolean; bannerImageUrl?: string; message?: string }> {
  const token = await getToken();
  const url = `${API_BASE_URL}/api/super-admin/dashboard-banners/upload-image`;

  if (Platform.OS === 'web') {
    const fd = new FormData();
    fd.append('image', {
      uri,
      name: name || 'banner.jpg',
      type: mimeType || 'image/jpeg',
    } as unknown as Blob);
    const res = await fetch(url, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: fd,
    });
    const json = (await res.json().catch(() => ({}))) as { bannerImageUrl?: string; message?: string };
    if (!res.ok || !json.bannerImageUrl) {
      return { ok: false, message: json.message || 'Banner image upload failed' };
    }
    return { ok: true, bannerImageUrl: json.bannerImageUrl };
  }

  const result = await FileSystem.uploadAsync(url, uri, {
    httpMethod: 'POST',
    uploadType: FileSystem.FileSystemUploadType.MULTIPART,
    fieldName: 'image',
    mimeType: mimeType || 'image/jpeg',
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });

  let json: { bannerImageUrl?: string; message?: string } = {};
  try {
    json = JSON.parse(result.body) as typeof json;
  } catch {
    return { ok: false, message: 'Invalid server response' };
  }

  if (result.status < 200 || result.status >= 300 || !json.bannerImageUrl) {
    return { ok: false, message: json.message || 'Banner image upload failed' };
  }
  return { ok: true, bannerImageUrl: json.bannerImageUrl };
}

export async function fetchDashboardBanners(opts?: {
  refresh?: boolean;
}): Promise<DashboardBannerFeed | null> {
  if (!opts?.refresh) {
    const cached = getCachedDashboardBanners();
    if (cached !== undefined) return cached;
    if (bannerInflight) return bannerInflight;
  }

  bannerInflight = (async () => {
    try {
      const res = await apiFetch('/api/dashboard-banners');
      if (!res.ok) {
        bannerMem = { at: Date.now(), data: null };
        return null;
      }
      const data = unwrapApiData<DashboardBannerFeed>(res.data);
      bannerMem = { at: Date.now(), data };
      return data;
    } finally {
      bannerInflight = null;
    }
  })();

  return bannerInflight;
}

export async function listDashboardBannersAdmin(includeInactive = true): Promise<DashboardBanner[]> {
  const qs = includeInactive ? '?includeInactive=1' : '';
  const res = await apiFetch(`/api/super-admin/dashboard-banners${qs}`);
  if (!res.ok) throw loadFailed(res, 'banners');
  return unwrapApiData<DashboardBanner[]>(res.data) ?? [];
}

export async function createDashboardBanner(
  payload: Partial<DashboardBanner> & Pick<DashboardBanner, 'title'>,
): Promise<DashboardBanner | null> {
  const res = await apiFetch('/api/super-admin/dashboard-banners', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  if (!res.ok) return null;
  return unwrapApiData<DashboardBanner>(res.data);
}

export async function updateDashboardBanner(
  id: string,
  payload: Partial<DashboardBanner>,
): Promise<DashboardBanner | null> {
  const res = await apiFetch(`/api/super-admin/dashboard-banners/${id}`, {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (!res.ok) return null;
  return unwrapApiData<DashboardBanner>(res.data);
}

export async function deleteDashboardBanner(id: string): Promise<boolean> {
  const res = await apiFetch(`/api/super-admin/dashboard-banners/${id}`, { method: 'DELETE' });
  return res.ok;
}

export async function reorderDashboardBanners(orderedIds: string[]): Promise<DashboardBanner[]> {
  const res = await apiFetch('/api/super-admin/dashboard-banners/reorder', {
    method: 'PUT',
    body: JSON.stringify({ orderedIds }),
  });
  if (!res.ok) return [];
  return unwrapApiData<DashboardBanner[]>(res.data) ?? [];
}

function isAssignedProgramTile(
  productCode: string,
  myPrograms: DashboardProgramTile[],
): boolean {
  const code = String(productCode || '').trim();
  if (!code) return false;
  return myPrograms.some(
    (program) =>
      program.assigned !== false &&
      productCodesMatchCatalog(code, program.productCode || program.key, program.name || program.productName),
  );
}

function programAlreadyBannered(
  program: DashboardProgramTile,
  banners: DashboardBanner[],
): boolean {
  return banners.some((banner) => {
    const code = String(banner.productCode || '').trim();
    if (!code) return false;
    return productCodesMatchCatalog(
      code,
      program.productCode || program.key,
      program.name || program.productName,
    );
  });
}

function resolveBannerCta(
  banner: DashboardBanner,
  actions: { onOpenPaths: () => void; onOpenProduct?: (productCode: string) => void },
  myClassesLabel: string,
  myPrograms: DashboardProgramTile[] = [],
) {
  if (banner.ctaAction === 'none') {
    return { ctaLabel: undefined, onCta: undefined };
  }

  const code = String(banner.productCode || '').trim();
  if (code && !isAssignedProgramTile(code, myPrograms)) {
    return { ctaLabel: undefined, onCta: undefined };
  }

  if (code && actions.onOpenProduct) {
    return {
      ctaLabel: banner.ctaLabel || `Open ${myClassesLabel}`,
      onCta: () => actions.onOpenProduct!(code),
    };
  }

  return {
    ctaLabel: banner.ctaLabel || `Open ${myClassesLabel}`,
    onCta: actions.onOpenPaths,
  };
}

export function buildWelcomeBannerSlides(
  myPrograms: DashboardProgramTile[],
  actions: { onOpenPaths: () => void; onOpenProduct?: (productCode: string) => void },
  options?: {
    feed?: DashboardBannerFeed | null;
    myClassesLabel?: string;
  },
): WelcomeBannerSlide[] {
  const myClassesLabel = options?.myClassesLabel ?? MY_CLASSES_LABEL;
  const feed = options?.feed;
  const includeFeaturedPrograms = feed?.includeFeaturedPrograms !== false;
  const banners = feed?.banners ?? [];

  const customSlides: WelcomeBannerSlide[] = banners.map((banner) => {
    const cta = resolveBannerCta(banner, actions, myClassesLabel, myPrograms);
    const colors = banner.gradientColors?.length >= 2
      ? banner.gradientColors
      : ['#0B1F3A', '#153456', '#1e4a7a'];
    return {
      id: banner.id,
      eyebrow: banner.eyebrow || undefined,
      title: banner.title,
      subtitle: banner.subtitle,
      gradient: colors as [string, string, ...string[]],
      bannerImageUrl: banner.bannerImageUrl ? resolveBannerImageUrl(banner.bannerImageUrl) : undefined,
      icon: banner.icon,
      ctaLabel: cta.ctaLabel,
      onCta: cta.onCta,
    };
  });

  if (customSlides.length > 0) {
    if (!includeFeaturedPrograms) return customSlides;
    const featured = buildFeaturedProgramSlides(
      myPrograms.filter((program) => !programAlreadyBannered(program, banners)),
      actions,
      myClassesLabel,
    );
    return [...customSlides, ...featured];
  }

  const welcome: WelcomeBannerSlide = {
    id: 'welcome',
    title: 'Discover ideas to success everyday',
    subtitle: 'Stream lessons, download offline, and learn smarter - built for schools.',
    gradient: ['#0B1F3A', '#153456', '#1e4a7a'],
    icon: 'school-outline',
    ctaLabel: `Open ${myClassesLabel}`,
    onCta: actions.onOpenPaths,
  };

  return [welcome, ...buildFeaturedProgramSlides(myPrograms, actions, myClassesLabel)];
}

function buildFeaturedProgramSlides(
  myPrograms: DashboardProgramTile[],
  actions: { onOpenPaths: () => void; onOpenProduct?: (productCode: string) => void },
  myClassesLabel: string,
): WelcomeBannerSlide[] {
  return myPrograms
    .filter((program) => program.assigned !== false)
    .slice(0, 5)
    .map((program) => ({
    id: program.productCode || program.key,
    eyebrow: 'Featured program',
    title: program.name,
    subtitle: program.subtitle,
    gradient: program.gradient,
    icon: program.icon,
    ctaLabel: `Open ${myClassesLabel}`,
    onCta:
      program.productCode && actions.onOpenProduct
        ? () => actions.onOpenProduct!(program.productCode!)
        : actions.onOpenPaths,
  }));
}
