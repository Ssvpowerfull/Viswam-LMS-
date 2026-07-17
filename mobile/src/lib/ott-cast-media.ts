import { NativeModules } from 'react-native';

/** True when the app was built with react-native-google-cast (not Expo Go). */
export function isGoogleCastNativeAvailable(): boolean {
  return Boolean(NativeModules.RNGCCastContext);
}

/** URLs Chromecast cannot play even though the phone player can. */
export function isNonCastableMediaUrl(url: string): boolean {
  const lower = String(url || '').trim().toLowerCase();
  if (!lower.startsWith('http')) return true;
  if (lower.includes('iframe.mediadelivery.net')) return true;
  if (lower.includes('player.mediadelivery.net')) return true;
  if (lower.includes('/embed/')) return true;
  if (/\/api\/(student|teacher|admin)\/ott\/downloads\/serve\//i.test(lower)) return true;
  if (lower.includes('/content-download?') && !lower.includes('token=')) return true;
  return false;
}

export function isCastableStreamUrl(url: string | null | undefined): url is string {
  const value = String(url || '').trim();
  if (!/^https?:\/\//i.test(value)) return false;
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

function castUrlScore(url: string): number {
  const lower = url.toLowerCase();
  if (lower.includes('.mp4') || lower.includes('/original') || lower.includes('play_')) return 0;
  if (lower.includes('.b-cdn.net') || lower.includes('cdn.viswam.com')) return 1;
  if (lower.includes('/uploads/')) return 2;
  if (lower.includes('.m3u8') || lower.includes('playlist.m3u8')) return 3;
  if (url.startsWith('https://')) return 4;
  return 5;
}

/** Prefer direct HTTPS media streams Chromecast can load (MP4/HLS/CDN). */
export function pickCastMediaUrl(candidates: Array<string | null | undefined>): string | null {
  const urls = candidates
    .map((u) => String(u || '').trim())
    .filter(isCastableStreamUrl);

  if (urls.length === 0) return null;

  return [...new Set(urls)].sort((a, b) => castUrlScore(a) - castUrlScore(b))[0];
}
