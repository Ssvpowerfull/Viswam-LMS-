import { NativeModules } from 'react-native';

/** True when the app was built with react-native-google-cast (not Expo Go). */
export function isGoogleCastNativeAvailable(): boolean {
  return Boolean(NativeModules.RNGCCastContext);
}

export function isCastableStreamUrl(url: string | null | undefined): url is string {
  const value = String(url || '').trim();
  return /^https?:\/\//i.test(value);
}

export function resolveCastContentType(url: string): string {
  const lower = url.toLowerCase().split('?')[0];
  if (lower.endsWith('.m3u8')) return 'application/x-mpegURL';
  if (lower.endsWith('.mpd')) return 'application/dash+xml';
  if (lower.endsWith('.webm')) return 'video/webm';
  if (lower.endsWith('.mp4')) return 'video/mp4';
  return 'video/mp4';
}

/** Prefer HTTPS URLs Chromecast can load. */
export function pickCastMediaUrl(candidates: Array<string | null | undefined>): string | null {
  const urls = candidates
    .map((u) => String(u || '').trim())
    .filter(isCastableStreamUrl);

  const https = urls.find((u) => u.startsWith('https://'));
  if (https) return https;

  return urls[0] || null;
}
