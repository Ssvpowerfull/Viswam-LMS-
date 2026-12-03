import { BUNNY_PROGRESS_SCRIPT } from './ott/playback-bridge';

export function isNativePlayableStreamUrl(url: string): boolean {
  const lower = url.toLowerCase();
  if (!lower.startsWith('http://') && !lower.startsWith('https://')) return false;
  if (lower.includes('iframe.mediadelivery.net')) return false;
  return (
    lower.includes('.m3u8') ||
    lower.includes('.mp4') ||
    lower.includes('/original') ||
    lower.includes('/content-download') ||
    lower.includes('/uploads/') ||
    lower.includes('.b-cdn.net') ||
    lower.includes('cdn.viswam.com') ||
    lower.includes('mediadelivery.net/play_')
  );
}

/** CDN and signed URLs must not get LMS Authorization headers (breaks expo-video). */
export function shouldAttachPlaybackAuthHeaders(url: string): boolean {
  const lower = String(url || '').trim().toLowerCase();
  if (!lower.startsWith('http')) return false;
  if (lower.includes('token=')) return false;
  if (lower.includes('.b-cdn.net')) return false;
  if (lower.includes('cdn.viswam.com')) return false;
  if (lower.includes('mediadelivery.net')) return false;
  if (lower.includes('/content-download')) return false;
  if (lower.includes('/uploads/')) return false;
  return true;
}

export function buildBunnyEmbedHtml(embedUrl: string): string {
  const url = new URL(embedUrl);
  url.searchParams.set('playerjs', 'true');
  const safe = url.toString().replace(/&/g, '&amp;').replace(/"/g, '&quot;');
  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1" />
  <style>html,body{margin:0;padding:0;background:#000;height:100%;overflow:hidden}</style>
  <script src="https://assets.mediadelivery.net/playerjs/player-0.1.0.min.js"></script>
</head>
<body>
  <iframe
    id="bunny-player"
    src="${safe}"
    style="position:fixed;inset:0;width:100%;height:100%;border:0"
    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
    allowfullscreen
  ></iframe>
  <script>${BUNNY_PROGRESS_SCRIPT}</script>
</body>
</html>`;
}
/** Prefer progressive MP4 for super-admin OTT catalog preview (parity with web). */
export function pickOttCatalogStreamPlaybackUrl(data: {
  playbackUrl: string;
  hlsUrl?: string | null;
  mp4Url?: string | null;
  nativePlaybackUrl?: string | null;
}): string {
  if (data.mp4Url) return data.mp4Url;
  if (data.playbackUrl.includes('iframe.mediadelivery.net')) return data.playbackUrl;
  const native = data.nativePlaybackUrl || '';
  if (native && !native.includes('.m3u8')) return native;
  return data.hlsUrl || data.playbackUrl || native;
}

export function dedupePlaybackUris(uris: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of uris) {
    const url = String(raw || '').trim();
    if (!url || !isNativePlayableStreamUrl(url) || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

/** Prefer progressive MP4 over HLS for faster first-frame on mobile native players. */
export function prioritizePlaybackUris(uris: string[]): string[] {
  const score = (url: string) => {
    const lower = url.toLowerCase();
    if (isBunny720Mp4Url(lower)) return 0;
    if (isRetiredBunnyPlayUrl(lower)) return 100;
    if (lower.includes('.mp4') || lower.includes('/original')) return 1;
    if (lower.includes('content-download')) return 2;
    if (lower.includes('.m3u8')) return 3;
    return 4;
  };
  return [...uris].sort((a, b) => score(a) - score(b));
}

export function isBunny720Mp4Url(url: string): boolean {
  return /\/play_720p\.mp4/i.test(url);
}

export function isBunnyHlsUrl(url: string): boolean {
  return /playlist\.m3u8/i.test(url);
}

/** Bunny renditions that are no longer published (240p, 360p, 480p, 1080p). */
export function isRetiredBunnyPlayUrl(url: string): boolean {
  return /\/play_(240|360|480|1080)p\.mp4/i.test(url);
}

/**
 * Bunny Stream native playback is play_720p.mp4, then playlist.m3u8.
 * Other play_* files and the original upload are not used once a Bunny stream URL is present.
 */
export function selectStreamPlaybackUris(uris: Array<string | null | undefined>): string[] {
  const clean = dedupePlaybackUris(uris).filter((url) => !isRetiredBunnyPlayUrl(url));
  const bunny720 = clean.find(isBunny720Mp4Url);
  const bunnyHls = clean.find(isBunnyHlsUrl);
  if (bunny720 || bunnyHls) {
    const out: string[] = [];
    if (bunny720) out.push(bunny720);
    if (bunnyHls && bunnyHls !== bunny720) out.push(bunnyHls);
    return out;
  }
  return prioritizePlaybackUris(clean);
}
