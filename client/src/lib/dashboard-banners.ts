import { HttpError, loadFailed } from "@/lib/http-error";
import {
  BookOpen,
  Calculator,
  GraduationCap,
  Languages,
  PlayCircle,
  Puzzle,
  Rocket,
  Sparkles,
  TrendingUp,
  Trophy,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { apiFetch, API_BASE_URL } from "@/lib/api-config";
import { resolveMediaUrl } from "@/lib/media-url";
import type { DashSlide, DashTile } from "@/components/desktop/StreamingDashboardShell";
import { productCodesMatchCatalog } from "@/lib/product-catalog-match";

export type DashboardBannerCtaAction = "open_paths" | "open_product" | "none";
export type DashboardBannerAudience = "all" | "admin" | "teacher";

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
  icon: string;
  sortOrder: number;
  isActive: boolean;
  audience: DashboardBannerAudience;
  includeFeaturedPrograms?: boolean;
};

export type DashboardBannerFeed = {
  banners: DashboardBanner[];
  includeFeaturedPrograms: boolean;
};

const BANNER_ICON_MAP: Record<string, LucideIcon> = {
  "school-outline": GraduationCap,
  "play-circle-outline": PlayCircle,
  "sparkles-outline": Sparkles,
  "trophy-outline": Trophy,
  "book-outline": BookOpen,
  "rocket-outline": Rocket,
  "bulb-outline": Sparkles,
  "language-outline": Languages,
  "trending-up-outline": TrendingUp,
  "calculator-outline": Calculator,
  "cash-outline": Wallet,
  "extension-puzzle-outline": Puzzle,
};

export const BANNER_ICON_OPTIONS = Object.keys(BANNER_ICON_MAP);

export const BANNER_GRADIENT_PRESETS: { label: string; colors: string[] }[] = [
  { label: "Navy", colors: ["#0B1F3A", "#153456", "#1e4a7a"] },
  { label: "Purple", colors: ["#1e3a5f", "#7c3aed"] },
  { label: "Teal", colors: ["#0f766e", "#14b8a6"] },
  { label: "Gold", colors: ["#78350f", "#d97706"] },
];

/** Recommended upload size for the mobile home carousel (2:1, object-contain). */
export const BANNER_IMAGE_RECOMMENDED_WIDTH = 1200;
export const BANNER_IMAGE_RECOMMENDED_HEIGHT = 600;
export const BANNER_IMAGE_ASPECT_RATIO =
  BANNER_IMAGE_RECOMMENDED_WIDTH / BANNER_IMAGE_RECOMMENDED_HEIGHT;
export const BANNER_IMAGE_SIZE_HINT = `${BANNER_IMAGE_RECOMMENDED_WIDTH} × ${BANNER_IMAGE_RECOMMENDED_HEIGHT} px (2:1)`;

/** Recommended upload size for the desktop/EXE home carousel (matches 16:4.5 slot). */
export const DESKTOP_BANNER_IMAGE_RECOMMENDED_WIDTH = 1600;
export const DESKTOP_BANNER_IMAGE_RECOMMENDED_HEIGHT = 450;
export const DESKTOP_BANNER_IMAGE_ASPECT_RATIO =
  DESKTOP_BANNER_IMAGE_RECOMMENDED_WIDTH / DESKTOP_BANNER_IMAGE_RECOMMENDED_HEIGHT;
export const DESKTOP_BANNER_IMAGE_SIZE_HINT = `${DESKTOP_BANNER_IMAGE_RECOMMENDED_WIDTH} × ${DESKTOP_BANNER_IMAGE_RECOMMENDED_HEIGHT} px (16:4.5)`;

export function resolveDashboardBannerImage(
  banner: Pick<DashboardBanner, "bannerImageUrl" | "desktopBannerImageUrl">,
  surface: "mobile" | "desktop",
): string {
  const mobile = resolveBannerImageUrl(banner.bannerImageUrl);
  const desktop = resolveBannerImageUrl(banner.desktopBannerImageUrl);
  if (surface === "desktop") return desktop || mobile;
  return mobile;
}

export function bannerIconToLucide(icon: string): LucideIcon {
  return BANNER_ICON_MAP[icon] || GraduationCap;
}

export function gradientColorsToCss(colors: string[]): string {
  const palette = colors.length >= 2 ? colors : ["#0B1F3A", "#153456", "#1e4a7a"];
  const stops = palette
    .map((color, index) => {
      const pct = palette.length === 1 ? 0 : Math.round((index / (palette.length - 1)) * 100);
      return `${color} ${pct}%`;
    })
    .join(", ");
  return `linear-gradient(135deg, ${stops})`;
}

async function readApiData<T>(res: Response): Promise<T | null> {
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) return null;
  return json.data as T;
}

export function resolveBannerImageUrl(url?: string): string {
  if (!url?.trim()) return "";
  return resolveMediaUrl(url.trim());
}

export async function uploadDashboardBannerImage(
  file: File,
): Promise<{ ok: boolean; bannerImageUrl?: string; message?: string }> {
  const token = localStorage.getItem("authToken");
  const formData = new FormData();
  formData.append("image", file);
  const base = (API_BASE_URL || "").replace(/\/$/, "");
  const res = await fetch(`${base}/api/super-admin/dashboard-banners/upload-image`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token || ""}`,
    },
    body: formData,
  });
  const json = await res.json().catch(() => ({} as { bannerImageUrl?: string; message?: string; success?: boolean }));
  if (!res.ok || json.success === false || !json.bannerImageUrl) {
    return { ok: false, message: json.message || "Banner image upload failed" };
  }
  return { ok: true, bannerImageUrl: json.bannerImageUrl as string };
}

export async function fetchDashboardBanners(): Promise<DashboardBannerFeed | null> {
  const res = await apiFetch("/api/dashboard-banners");
  return readApiData<DashboardBannerFeed>(res);
}

export async function listDashboardBannersAdmin(includeInactive = true): Promise<DashboardBanner[]> {
  const qs = includeInactive ? "?includeInactive=1" : "";
  const res = await apiFetch(`/api/super-admin/dashboard-banners${qs}`);
  if (!res.ok) throw loadFailed(res, "banners");
  const json = await res.json();
  if (!json.success) throw new HttpError(res.status, json.message || "Could not load banners.");
  return (json.data as DashboardBanner[]) ?? [];
}

export async function createDashboardBanner(
  payload: Partial<DashboardBanner> & Pick<DashboardBanner, "title">,
): Promise<DashboardBanner | null> {
  const res = await apiFetch("/api/super-admin/dashboard-banners", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return readApiData<DashboardBanner>(res);
}

export async function updateDashboardBanner(
  id: string,
  payload: Partial<DashboardBanner>,
): Promise<DashboardBanner | null> {
  const res = await apiFetch(`/api/super-admin/dashboard-banners/${id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  return readApiData<DashboardBanner>(res);
}

export async function deleteDashboardBanner(id: string): Promise<boolean> {
  const res = await apiFetch(`/api/super-admin/dashboard-banners/${id}`, { method: "DELETE" });
  const json = await res.json().catch(() => ({}));
  return res.ok && json.success === true;
}

export async function reorderDashboardBanners(orderedIds: string[]): Promise<DashboardBanner[]> {
  const res = await apiFetch("/api/super-admin/dashboard-banners/reorder", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ orderedIds }),
  });
  const data = await readApiData<DashboardBanner[]>(res);
  return data ?? [];
}

function isAssignedProgramTile(productCode: string, myPrograms: DashTile[]): boolean {
  const code = String(productCode || "").trim();
  if (!code) return false;
  return myPrograms.some(
    (program) =>
      program.assigned !== false &&
      productCodesMatchCatalog(code, program.productCode || program.key, program.name),
  );
}

function programAlreadyBannered(program: DashTile, banners: DashboardBanner[]): boolean {
  return banners.some((banner) => {
    const code = String(banner.productCode || "").trim();
    if (!code) return false;
    return productCodesMatchCatalog(code, program.productCode || program.key, program.name);
  });
}

function resolveBannerCta(
  banner: DashboardBanner,
  onOpenBrowse: () => void,
  myClassesLabel: string,
  onOpenProduct?: (productCode?: string) => void,
  myPrograms: DashTile[] = [],
) {
  if (banner.ctaAction === "none") {
    return { ctaLabel: undefined, onCta: undefined };
  }

  const code = String(banner.productCode || "").trim();
  if (code && !isAssignedProgramTile(code, myPrograms)) {
    return { ctaLabel: undefined, onCta: undefined };
  }

  if (code && onOpenProduct) {
    return {
      ctaLabel: banner.ctaLabel || `Open ${myClassesLabel}`,
      onCta: () => onOpenProduct(code),
    };
  }

  return {
    ctaLabel: banner.ctaLabel || `Open ${myClassesLabel}`,
    onCta: onOpenBrowse,
  };
}

export function buildWelcomeBannerSlides(
  myPrograms: DashTile[],
  onOpenBrowse: () => void,
  myClassesLabel = "My Programs",
  options?: {
    feed?: DashboardBannerFeed | null;
    onOpenProduct?: (productCode?: string) => void;
  },
): DashSlide[] {
  const feed = options?.feed;
  const includeFeaturedPrograms = feed?.includeFeaturedPrograms !== false;
  const banners = feed?.banners ?? [];

  const customSlides: DashSlide[] = banners.map((banner) => {
    const cta = resolveBannerCta(
      banner,
      onOpenBrowse,
      myClassesLabel,
      options?.onOpenProduct,
      myPrograms,
    );
    return {
      id: banner.id,
      eyebrow: banner.eyebrow || undefined,
      title: banner.title,
      subtitle: banner.subtitle,
      gradient: gradientColorsToCss(banner.gradientColors),
      bannerImageUrl: resolveDashboardBannerImage(banner, "desktop") || undefined,
      icon: bannerIconToLucide(banner.icon),
      ctaLabel: cta.ctaLabel,
      onCta: cta.onCta,
    };
  });

  if (customSlides.length > 0) {
    if (!includeFeaturedPrograms) return customSlides;
    return [
      ...customSlides,
      ...buildFeaturedProgramSlides(
        myPrograms.filter((program) => !programAlreadyBannered(program, banners)),
        onOpenBrowse,
        myClassesLabel,
        options?.onOpenProduct,
      ),
    ];
  }

  const welcome: DashSlide = {
    id: "welcome",
    title: "Discover ideas to success everyday",
    subtitle: "Stream lessons, download offline, and learn smarter — built for schools.",
    gradient: "linear-gradient(135deg, #0B1F3A 0%, #153456 50%, #1e4a7a 100%)",
    icon: GraduationCap,
    ctaLabel: `Open ${myClassesLabel}`,
    onCta: onOpenBrowse,
  };

  return [welcome, ...buildFeaturedProgramSlides(myPrograms, onOpenBrowse, myClassesLabel, options?.onOpenProduct)];
}

function buildFeaturedProgramSlides(
  myPrograms: DashTile[],
  onOpenBrowse: () => void,
  myClassesLabel: string,
  onOpenProduct?: (productCode?: string) => void,
): DashSlide[] {
  return myPrograms
    .filter((program) => program.assigned !== false)
    .slice(0, 5)
    .map((program) => ({
    id: program.key,
    eyebrow: "Featured program",
    title: program.name,
    subtitle: program.subtitle,
    gradient: program.gradient,
    icon: program.icon,
    ctaLabel: `Open ${myClassesLabel}`,
    onCta:
      program.productCode && onOpenProduct
        ? () => onOpenProduct(program.productCode)
        : program.onPress || onOpenBrowse,
  }));
}
