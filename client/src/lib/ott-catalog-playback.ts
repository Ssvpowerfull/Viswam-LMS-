import { getContentDownloadProxyUrl } from "@/lib/api-config";
import { isBunnyStreamEmbedUrl, isCdnHostedUrl, resolveMediaUrl } from "@/lib/media-url";

export type StreamPlaybackFields = {
  playbackUrl: string;
  hlsUrl?: string | null;
  mp4Url?: string | null;
  nativePlaybackUrl?: string | null;
};

/** Super-admin catalog on web/desktop — Bunny iframe avoids CDN CORS / token issues in Electron. */
export function pickOttCatalogStreamPlaybackUrl(data: StreamPlaybackFields): string {
  if (data.playbackUrl.includes("iframe.mediadelivery.net")) {
    return data.playbackUrl;
  }
  if (data.mp4Url) return data.mp4Url;
  const native = data.nativePlaybackUrl || "";
  if (native && !native.includes(".m3u8")) return native;
  return data.hlsUrl || data.playbackUrl || native;
}

/** Resolve uploaded file / CDN URLs for inline HTML5 playback in super-admin catalog. */
export function resolveOttCatalogFilePlaybackUrl(source: string, title?: string): string {
  const stored = String(source || "").trim();
  if (!stored) return "";

  const resolved = resolveMediaUrl(stored);
  if (!resolved) return "";

  if (
    resolved.startsWith("/uploads/") ||
    resolved.includes("/uploads/content/") ||
    resolved.includes("/uploads/files/")
  ) {
    return resolved;
  }

  if (isBunnyStreamEmbedUrl(resolved) || isCdnHostedUrl(resolved)) {
    return resolved;
  }

  const proxy = getContentDownloadProxyUrl(stored, title);
  return proxy || resolved;
}

export function isBunnyStreamEmbedPlaybackUrl(url: string): boolean {
  return /iframe\.mediadelivery\.net/i.test(String(url || "").trim());
}

export function isProgressiveVideoPlaybackUrl(url: string): boolean {
  const raw = String(url || "").trim();
  if (!raw) return false;
  if (raw.startsWith("viswam-ott://") || raw.startsWith("blob:") || raw.startsWith("data:")) {
    return true;
  }
  // Desktop EXE local offline server (http://127.0.0.1:port/ott/play?…)
  if (/\/ott\/play(\?|$)/i.test(raw)) return true;
  if (/\.(mp4|webm|mov|m4v|mkv)(\?|$)/i.test(raw)) return true;
  if (
    raw.includes("/uploads/") ||
    raw.includes("/content-download") ||
    raw.includes("/content-preview")
  ) {
    return true;
  }
  return false;
}
