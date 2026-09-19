import { NativeModules } from 'react-native';
import { shouldAttachPlaybackAuthHeaders } from '@/src/lib/ott-stream-playback';

/** True when the app was built with react-native-google-cast (not Expo Go). */
export function isGoogleCastNativeAvailable(): boolean {
  return Boolean(NativeModules.RNGCCastContext);
}

/** LMS proxy URLs the phone can play but a Cast receiver cannot (no app JWT headers). */
export function isLmsProxyPlaybackUrl(url: string): boolean {
  const lower = String(url || '').trim().toLowerCase();
  if (!lower.startsWith('http')) return false;
  if (lower.includes('/content-download?')) return true;
  if (/\/api\/(student|teacher|admin)\//i.test(lower)) return true;
  return shouldAttachPlaybackAuthHeaders(url);
}

/** URLs Chromecast cannot play even though the phone player can. */
export function isNonCastableMediaUrl(url: string): boolean {
  const lower = String(url || '').trim().toLowerCase();
  if (!lower.startsWith('http')) return true;
  if (lower.includes('iframe.mediadelivery.net')) return true;
  if (lower.includes('player.mediadelivery.net')) return true;
  if (lower.includes('/embed/')) return true;
  if (isLmsProxyPlaybackUrl(url)) return true;
  return false;
}

export function isCastableStreamUrl(
  url: string | null | undefined,
  options?: { deviceHosted?: boolean },
): url is string {
  const value = String(url || '').trim();
  if (!/^https?:\/\//i.test(value)) return false;
  if (options?.deviceHosted) {
    // Offline URLs come from our local server, not an LMS endpoint requiring JWT headers.
    try {
      const parsed = new URL(value);
      return parsed.protocol === 'http:' && Boolean(parsed.port) &&
        /^\/[^/]+\.mp4$/i.test(parsed.pathname) &&
        !['localhost', '0.0.0.0', '[::1]'].includes(parsed.hostname) &&
        !parsed.hostname.startsWith('127.');
    } catch {
      return false;
    }
  }
  return !isNonCastableMediaUrl(value);
}

export function resolveCastContentType(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.m3u8') || lower.includes('playlist.m3u8')) return 'application/x-mpegURL';
  if (lower.endsWith('.mpd')) return 'application/dash+xml';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  return 'video/mp4';
}

export function isHlsCastUrl(url: string): boolean {
  const lower = url.toLowerCase();
  return lower.includes('.m3u8') || lower.includes('playlist.m3u8');
}

function castUrlScore(url: string): number {
  const lower = url.toLowerCase();
  if (isLmsProxyPlaybackUrl(url)) return 100;
  if (lower.includes('.mp4') || lower.includes('/original') || lower.includes('play_')) return 0;
  if (lower.includes('.b-cdn.net') || lower.includes('cdn.viswam.com')) return 1;
  if (lower.includes('mediadelivery.net/')) return 2;
  if (lower.includes('/uploads/')) return 3;
  if (lower.includes('.m3u8') || lower.includes('playlist.m3u8')) return 4;
  if (url.startsWith('https://')) return 5;
  return 6;
}

/** Prefer direct HTTPS media streams Chromecast can load (MP4/HLS/CDN). */
export function pickCastMediaUrl(candidates: Array<string | null | undefined>): string | null {
  const urls = candidates
    .map((u) => String(u || '').trim())
    .filter((url) => isCastableStreamUrl(url));

  if (urls.length === 0) return null;

  return [...new Set(urls)].sort((a, b) => castUrlScore(a) - castUrlScore(b))[0];
}
