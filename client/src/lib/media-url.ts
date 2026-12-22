import { API_BASE_URL, getMediaBaseUrl, MEDIA_BASE_URL } from "@/lib/api-config";
import { isDesktopApp } from "@/lib/is-desktop-app";

const CDN_BASE =
  import.meta.env.VITE_CDN_BASE_URL ||
  import.meta.env.VITE_CDN_PUBLIC_BASE_URL ||
  "";

const CDN_HOST_ALLOWLIST = (import.meta.env.VITE_CDN_HOST_ALLOWLIST || "")
  .split(",")
  .map((h: string) => h.trim().toLowerCase())
  .filter(Boolean);

const DEFAULT_CDN_HOST_PATTERNS = [
  "cloudflare.com",
  "cloudflarestorage.com",
  "r2.dev",
  "r2.cloudflarestorage.com",
];

export function isAbsoluteMediaUrl(url: string): boolean {
  const t = url.trim();
  return t.startsWith("http://") || t.startsWith("https://") || t.startsWith("//");
}

export function isBunnyStreamEmbedUrl(url: string): boolean {
  return /iframe\.mediadelivery\.net/i.test(url?.trim() || "");
}

export function isCdnHostedUrl(url: string): boolean {
  if (!isAbsoluteMediaUrl(url)) return false;
  try {
    const host = new URL(url.startsWith("//") ? `https:${url}` : url).hostname.toLowerCase();
    if (CDN_HOST_ALLOWLIST.some((h: string) => host === h || host.endsWith(`.${h}`))) return true;
    return DEFAULT_CDN_HOST_PATTERNS.some((p) => host === p || host.endsWith(`.${p}`));
  } catch {
    return false;
  }
}

/** Desktop / Electron: same-origin /uploads is proxied to the API server in main.cjs. */
function resolveDesktopUploadsUrl(raw: string): string | null {
  if (!raw.startsWith("/uploads/")) return null;
  if (typeof window === "undefined") return null;
  const isDesktop =
    window.viswamDesktop?.isDesktopApp || import.meta.env.VITE_DESKTOP_BUILD === "true";
  if (!isDesktop) return null;
  return raw;
}

/** Collapse an absolute API upload URL to a same-origin path for the desktop proxy. */
export function toSameOriginUploadPath(url: string): string {
  const raw = url.trim();
  if (raw.startsWith("/uploads/")) return raw;
  try {
    const parsed = new URL(raw);
    if (parsed.pathname.startsWith("/uploads/")) {
      return `${parsed.pathname}${parsed.search}`;
    }
    const mediaOrigin = getMediaBaseUrl();
    if (mediaOrigin && raw.startsWith(`${mediaOrigin}/uploads/`)) {
      return raw.slice(mediaOrigin.length);
    }
    const baked = (MEDIA_BASE_URL || "").replace(/\/$/, "");
    if (baked && baked !== mediaOrigin && raw.startsWith(`${baked}/uploads/`)) {
      return raw.slice(baked.length);
    }
    for (const local of ["http://localhost:5000", "http://127.0.0.1:5000"]) {
      if (raw.startsWith(`${local}/uploads/`)) {
        return raw.slice(local.length);
      }
    }
  } catch {
    /* ignore */
  }
  return raw;
}

/** Resolve poster/media URL for the desktop shell (bundled + live Vercel modes). */
export function resolveDesktopPosterUrl(resolved: string): string {
  const path = toSameOriginUploadPath(resolved);
  if (!path.startsWith("/uploads/")) return resolved;

  // API host from Electron proxy (local or production) — not the baked build default.
  const mediaOrigin = getMediaBaseUrl();
  if (mediaOrigin) return `${mediaOrigin}${path}`;

  if (typeof window === "undefined") return path;
  const apiBase = window.viswamDesktop?.apiBaseUrl?.trim();
  if (!apiBase) return path;
  return `${apiBase.replace(/\/$/, "")}${path}`;
}

/**
 * Resolve media for playback/thumbnails.
 * - Full Cloudflare CDN URLs are kept as-is.
 * - /uploads/... prefers the API origin (Vite/Electron proxy) so local + desktop dev match upload target.
 */
export function resolveMediaUrl(url?: string | null): string {
  if (!url?.trim()) return "";
  const raw = url.trim();
  if (raw.startsWith("//")) return `https:${raw}`;
  if (isAbsoluteMediaUrl(raw)) return raw;

  if (raw.startsWith("/uploads/")) {
    const cdn = CDN_BASE.replace(/\/+$/, "");
    if (cdn) return `${cdn}${raw}`;

    const desktopUploads = resolveDesktopUploadsUrl(raw);
    if (desktopUploads) return desktopUploads;

    // Desktop EXE + Vercel web: same-origin /uploads is proxied to the API server.
    if (typeof window !== "undefined" && (isDesktopApp() || !API_BASE_URL)) {
      return raw;
    }

    const apiOrigin = (API_BASE_URL || "").replace(/\/$/, "");
    if (apiOrigin) return `${apiOrigin}${raw}`;

    const mediaOrigin = (MEDIA_BASE_URL || "").replace(/\/$/, "");
    return mediaOrigin ? `${mediaOrigin}${raw}` : raw;
  }

  // Same-origin API / local offline paths — keep relative so Electron proxy + JWT query work.
  if (
    raw.startsWith("/api/") ||
    raw.startsWith("/ott/") ||
    raw.startsWith("/abacus-api/")
  ) {
    if (typeof window !== "undefined" && (isDesktopApp() || !API_BASE_URL)) {
      return raw;
    }
    const apiOrigin = (API_BASE_URL || getMediaBaseUrl() || "").replace(/\/$/, "");
    return apiOrigin ? `${apiOrigin}${raw}` : raw;
  }

  const fileOrigin = (getMediaBaseUrl() || API_BASE_URL || MEDIA_BASE_URL || "").replace(/\/$/, "");
  if (raw.startsWith("/")) return `${fileOrigin}${raw}`;
  return `${fileOrigin}/${raw}`;
}

/** Product dashboard poster — busts Chromium cache when the stored URL changes. */
export function resolveProductPosterUrl(
  posterUrl?: string | null,
  cacheKey?: string | null,
): string | undefined {
  const raw = String(posterUrl || "").trim();
  if (!raw) return undefined;

  const desktop =
    typeof window !== "undefined" &&
    (isDesktopApp() || import.meta.env.VITE_DESKTOP_BUILD === "true");

  let url: string;
  if (raw.startsWith("//")) {
    url = `https:${raw}`;
  } else if (raw.startsWith("http://") || raw.startsWith("https://")) {
    url = raw;
  } else if (desktop) {
    const base = getMediaBaseUrl();
    url = base ? (raw.startsWith("/") ? `${base}${raw}` : `${base}/${raw}`) : raw;
  } else {
    const resolved = resolveMediaUrl(raw);
    if (!resolved) return undefined;
    url = resolved;
  }

  const bust = String(cacheKey || raw).trim();
  if (!bust) return url;
  const sep = url.includes("?") ? "&" : "?";
  return `${url}${sep}v=${encodeURIComponent(bust)}`;
}
