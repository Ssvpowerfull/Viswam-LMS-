// API config
// - Development: use local/non-SSL backend if needed
// - Production: MUST use HTTPS API endpoint (no mixed content)

import { isCdnHostedUrl, resolveMediaUrl } from "./media-url";
import { handleSessionSuperseded } from "./session-auth";

/**
 * Production on Vercel: same-origin `/api` (vercel.json → DigitalOcean).
 * HTTP API URLs in env are ignored in production to prevent mixed-content blocks.
 */
const PRODUCTION_API_PROXY = "";

declare global {
  interface Window {
    viswamDesktop?: {
      apiBaseUrl?: string;
      apiDirectUrl?: string;
      isDesktopApp?: boolean;
      isLocalApi?: boolean;
      appVersion?: string;
      ottOffline?: import('./desktop-ott-offline').DesktopOttOffline;
      setContentProtection?: (
        enabled: boolean,
      ) => Promise<{ ok: boolean; enabled?: boolean; message?: string }>;
      saveTextFile?: (
        defaultFilename: string,
        content: string,
        mime?: string,
      ) => Promise<{ ok: boolean; cancelled?: boolean; filePath?: string; message?: string }>;
      saveBinaryFromUrl?: (
        downloadUrl: string,
        defaultFilename: string,
      ) => Promise<{ ok: boolean; cancelled?: boolean; filePath?: string; message?: string }>;
      saveBinaryFile?: (
        defaultFilename: string,
        base64Content: string,
        mimeType?: string,
      ) => Promise<{ ok: boolean; cancelled?: boolean; filePath?: string; message?: string }>;
      fetchBinaryFromUrl?: (
        downloadUrl: string,
      ) => Promise<{ ok: boolean; base64?: string; status?: number; message?: string }>;
    };
    __VISWAM_API_DIRECT__?: string;
  }
}

/** Desktop bundled shell: same-origin /api via Electron proxy (see viswam-desktop main.cjs). */
const DESKTOP_DEFAULT_API = "";

function resolveProductionApiBaseUrl(): string {
  if (typeof window !== "undefined" && window.viswamDesktop?.apiBaseUrl) {
    return window.viswamDesktop.apiBaseUrl.replace(/\/$/, "");
  }
  if (import.meta.env.VITE_DESKTOP_BUILD === "true") {
    const desktop = import.meta.env.VITE_API_URL_PROD?.trim();
    if (desktop) return desktop.replace(/\/$/, "");
    return PRODUCTION_API_PROXY;
  }
  // Smart TV packages (Tizen / webOS) call the API host directly — often HTTP on LAN/VPS.
  if (import.meta.env.VITE_TV_BUILD === "true") {
    const tvApi = import.meta.env.VITE_API_URL_PROD?.trim();
    if (tvApi) return tvApi.replace(/\/$/, "");
    return DEV_DIRECT_API;
  }
  const fromEnv = import.meta.env.VITE_API_URL_PROD?.trim() ?? "";
  if (fromEnv.startsWith("https://")) return fromEnv.replace(/\/$/, "");
  return PRODUCTION_API_PROXY;
}

function resolveDevApiBaseUrl(): string {
  const raw = import.meta.env.VITE_API_URL?.trim();
  // Same-origin /api → Vite dev server proxies to localhost:5000 (no CORS).
  if (raw === "proxy") return "";
  return (raw || "http://localhost:5000").replace(/\/$/, "");
}

const DEV_DIRECT_API = (() => {
  const raw = import.meta.env.VITE_API_URL?.trim();
  if (raw === "proxy") return "http://localhost:5000";
  return (raw || "http://localhost:5000").replace(/\/$/, "");
})();

export const API_BASE_URL =
  import.meta.env.MODE === "production"
    ? resolveProductionApiBaseUrl()
    : resolveDevApiBaseUrl();

/**
 * Large OTT uploads must bypass Vercel /api proxy (~4.5MB limit) and hit the VPS directly.
 */
export function resolveLargeUploadApiBaseUrl(): string {
  if (typeof window !== "undefined") {
    const fromDesktop =
      window.viswamDesktop?.apiDirectUrl?.trim() ||
      window.viswamDesktop?.apiBaseUrl?.trim() ||
      window.__VISWAM_API_DIRECT__?.trim();
    if (fromDesktop) return fromDesktop.replace(/\/$/, "");
  }

  const fromEnv =
    import.meta.env.VITE_UPLOAD_API_URL?.trim() ||
    import.meta.env.VITE_API_URL_PROD?.trim();
  if (fromEnv?.startsWith("http://") || fromEnv?.startsWith("https://")) {
    return fromEnv.replace(/\/$/, "");
  }

  if (import.meta.env.MODE === "production" && !API_BASE_URL) {
    const media = MEDIA_BASE_URL.replace(/\/$/, "");
    // HTTPS pages cannot POST to plain HTTP (mixed content) — fall back to same-origin /api.
    if (
      typeof window !== "undefined" &&
      window.location.protocol === "https:" &&
      media.startsWith("http://")
    ) {
      return "";
    }
    return media;
  }

  // Dev with Vite proxy (API_BASE_URL === "") — large uploads must hit the backend directly.
  if (!API_BASE_URL) {
    return DEV_DIRECT_API;
  }

  return API_BASE_URL;
}

/**
 * Origin for /uploads/... files (DigitalOcean). API calls may use '' (Vercel /api proxy).
 */
export const MEDIA_BASE_URL =
  import.meta.env.VITE_MEDIA_BASE_URL?.trim().replace(/\/$/, "") ||
  DEV_DIRECT_API ||
  "http://68.183.90.4:5000";

/**
 * Runtime media/API origin — on desktop uses Electron proxy target (local or VPS).
 * Baked VITE_MEDIA_BASE_URL is only a fallback when preload has not set apiDirectUrl.
 */
export function getMediaBaseUrl(): string {
  if (typeof window !== "undefined") {
    const fromDesktop =
      window.viswamDesktop?.apiDirectUrl?.trim() ||
      window.viswamDesktop?.apiBaseUrl?.trim();
    if (fromDesktop) return fromDesktop.replace(/\/$/, "");
  }
  const fromEnv = import.meta.env.VITE_MEDIA_BASE_URL?.trim();
  if (fromEnv) return fromEnv.replace(/\/$/, "");
  return MEDIA_BASE_URL.replace(/\/$/, "");
}

/** True when desktop shell proxies to localhost (dev / start:local). */
export function isDesktopLocalApi(): boolean {
  if (typeof window === "undefined") return false;
  if (window.viswamDesktop?.isLocalApi) return true;
  const direct = window.viswamDesktop?.apiDirectUrl?.trim() || "";
  try {
    const host = new URL(direct).hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
}

/** Abacus API — same backend as main LMS. */
export const ABACUS_API_BASE_URL = API_BASE_URL;

/** PDFs on our hosts can load in an iframe without the student proxy. */
export function isOurBackendPdfUrl(url: string): boolean {
  if (isCdnHostedUrl(url)) return false;
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    const mediaHost = (() => {
      try {
        return new URL(MEDIA_BASE_URL).hostname;
      } catch {
        return "";
      }
    })();
    const apiHost = (() => {
      try {
        return API_BASE_URL ? new URL(API_BASE_URL).hostname : "";
      } catch {
        return "";
      }
    })();
    return (
      host === mediaHost ||
      host === apiHost ||
      host === "localhost" ||
      host === "127.0.0.1" ||
      host === "68.183.90.4" ||
      host === "206.189.179.75"
    );
  } catch {
    return true;
  }
}

/** Domains known to block datacenter IPs — serve directly to browser */
const DIRECT_FETCH_DOMAINS = [
  "ncert.nic.in",
  "ncertbooks.prashanthellina.com",
];

export function shouldFetchDirectly(url: string): boolean {
  try {
    const host = new URL(url).hostname;
    return DIRECT_FETCH_DOMAINS.some((d) => host === d || host.endsWith("." + d));
  } catch {
    return false;
  }
}

const PDF_IFRAME_CHROMELESS_HASH = "toolbar=0&navpanes=0&scrollbar=1&view=FitH";

/** Hide browser PDF viewer toolbar (download / print / menu) where supported. */
export function appendPdfViewerChromelessHash(src: string): string {
  if (!src) return "";
  const lower = src.toLowerCase();
  if (
    lower.includes("youtube.com") ||
    lower.includes("youtu.be") ||
    lower.includes("vimeo.com")
  ) {
    return src;
  }

  try {
    const url = new URL(src);
    const existing = url.hash ? url.hash.replace(/^#/, "") : "";
    const parts = existing
      ? existing.split("&").filter((p) => p && !p.startsWith("toolbar=") && !p.startsWith("navpanes="))
      : [];
    parts.push(...PDF_IFRAME_CHROMELESS_HASH.split("&"));
    url.hash = parts.join("&");
    return url.toString();
  } catch {
    if (src.includes("#")) {
      return `${src}&${PDF_IFRAME_CHROMELESS_HASH}`;
    }
    return `${src}#${PDF_IFRAME_CHROMELESS_HASH}`;
  }
}

/** Absolute URL for a stored content file path or full URL (Cloudflare CDN when configured). */
export function normalizeContentFileUrl(fileUrl: string): string {
  return resolveMediaUrl(fileUrl);
}

/**
 * PDF bytes via API proxy + JWT query (iframe and PDF.js).
 * Use on digital boards where embedded browser PDF plugins fail.
 */
/** Full http(s) URL for server-side PDF proxy (backend fetches from DigitalOcean). */
export function toAbsoluteMediaUrlForProxy(fileUrl: string): string {
  const raw = fileUrl?.trim() || "";
  if (!raw) return "";
  if (raw.startsWith("http://") || raw.startsWith("https://")) return raw;
  // Desktop uses Electron apiDirectUrl at runtime — not the baked VITE_MEDIA_BASE_URL.
  const base = getMediaBaseUrl().replace(/\/$/, "");
  return raw.startsWith("/") ? `${base}${raw}` : `${base}/${raw}`;
}

/** HTTPS pages cannot fetch http:// assets directly (mixed content). */
export function mustProxyPdfOnClient(fileUrl: string): boolean {
  if (typeof window === "undefined") return false;
  if (window.location.protocol !== "https:") return false;
  const abs = toAbsoluteMediaUrlForProxy(fileUrl);
  return abs.startsWith("http://");
}

export function getPdfContentPreviewProxyUrl(fileUrl: string, title?: string): string {
  const absolute = toAbsoluteMediaUrlForProxy(fileUrl);
  if (!absolute) return "";
  if (shouldFetchDirectly(absolute)) return absolute;

  const token = getContentAuthToken();
  return (
    `${API_BASE_URL}/api/student/content-preview` +
    `?url=${encodeURIComponent(absolute)}` +
    `&filename=${encodeURIComponent(title || "preview.pdf")}` +
    `&token=${encodeURIComponent(token)}`
  );
}

function downloadFilename(title: string, fileUrl: string): string {
  const safeTitle = title?.trim() || "document";
  try {
    const pathOnly = fileUrl.startsWith("http")
      ? new URL(fileUrl).pathname
      : fileUrl.split("?")[0] || "";
    const ext = pathOnly.match(/\.[a-z0-9]+$/i)?.[0] || "";
    if (ext && safeTitle.toLowerCase().endsWith(ext.toLowerCase())) return safeTitle;
    if (ext) return `${safeTitle}${ext}`;
  } catch {
    /* ignore */
  }
  if (/\.pdf(\?|$)/i.test(fileUrl)) {
    return safeTitle.toLowerCase().endsWith(".pdf") ? safeTitle : `${safeTitle}.pdf`;
  }
  const sheetExt = fileUrl.match(/\.(xlsx|xls|ods|csv)(\?|$)/i);
  if (sheetExt) {
    const ext = `.${sheetExt[1].toLowerCase()}`;
    return safeTitle.toLowerCase().endsWith(ext) ? safeTitle : `${safeTitle}${ext}`;
  }
  return safeTitle;
}

/** JWT / session token for authenticated content proxy fetches. */
export function getContentAuthToken(): string {
  if (typeof window === "undefined") return "";
  return (
    localStorage.getItem("authToken") ||
    localStorage.getItem("superAdminToken") ||
    ""
  );
}

/** Authenticated download for PDFs, spreadsheets, and other uploaded documents. */
export function getContentDownloadProxyUrl(fileUrl: string, title?: string): string {
  const absolute = toAbsoluteMediaUrlForProxy(fileUrl);
  if (!absolute) return "";
  const token = getContentAuthToken();
  const filename = downloadFilename(title || "document", absolute);
  return (
    `${API_BASE_URL}/api/student/content-download` +
    `?url=${encodeURIComponent(absolute)}` +
    `&filename=${encodeURIComponent(filename)}` +
    `&token=${encodeURIComponent(token)}`
  );
}

function isSameOriginMediaUrl(url: string): boolean {
  if (typeof window === "undefined") return true;
  if (url.startsWith("/") || url.startsWith("blob:") || url.startsWith("data:")) {
    return true;
  }
  try {
    return new URL(url).origin === window.location.origin;
  } catch {
    return false;
  }
}

function resolvePdfPreviewBaseUrl(fileUrl: string, title?: string): string {
  const absolute = normalizeContentFileUrl(fileUrl);
  if (!absolute) return "";

  if (absolute.startsWith("blob:") || absolute.startsWith("data:")) {
    return absolute;
  }

  if (shouldFetchDirectly(absolute)) {
    return absolute;
  }

  // Same-origin /uploads (Vercel rewrite or Vite proxy) — inline iframe, no download popup.
  if (absolute.startsWith("/uploads/")) {
    return absolute;
  }

  if (
    isOurBackendPdfUrl(absolute) &&
    !mustProxyPdfOnClient(fileUrl) &&
    isSameOriginMediaUrl(absolute)
  ) {
    return absolute;
  }

  return getPdfContentPreviewProxyUrl(fileUrl, title);
}

/** Prefer same-origin /uploads for “Open in new tab” (avoids JSON error from content-preview). */
export function getPdfOpenInNewTabUrl(fileUrl: string, title?: string): string {
  const base = resolvePdfPreviewBaseUrl(fileUrl, title);
  return appendPdfViewerChromelessHash(base);
}

/**
 * `src` for student PDF iframes. External URLs use `/content-preview` with `token` in the query
 * because the browser cannot send `Authorization` on iframe navigations.
 */
export function getStudentPdfPreviewIframeSrc(
  fileUrl: string,
  title?: string
): string {
  const base = resolvePdfPreviewBaseUrl(fileUrl, title);
  return appendPdfViewerChromelessHash(base);
}

/** PDF iframe src for any role (super-admin subject content, dashboard, etc.). */
export function getEmbeddedPdfIframeSrc(fileUrl: string, title?: string): string {
  return getStudentPdfPreviewIframeSrc(fileUrl, title);
}

export const apiFetch = async (endpoint: string, options: RequestInit = {}) => {
  const url = endpoint.startsWith("http")
    ? endpoint
    : `${API_BASE_URL}${endpoint.startsWith("/") ? endpoint : "/" + endpoint}`;

  const token = localStorage.getItem("authToken");

  const headers = {
    "Content-Type": "application/json",
    ...(token && { Authorization: `Bearer ${token}` }),
    ...(options.headers || {})
  };

  const response = await fetch(url, {
    ...options,
    headers
  });

  if (response.status === 401 && token) {
    const body = await response.clone().json().catch(() => ({}));
    handleSessionSuperseded(response.status, body);
  }

  return response;
};

export default API_BASE_URL;

