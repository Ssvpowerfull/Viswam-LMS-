/**
 * S-03: Google Cast from the Windows app. The Electron main process owns discovery and the TV connection
 * (viswam-desktop/electron/cast-sender.cjs); this file only picks URLs and talks to the preload bridge.
 * URL choice and link-expiry rules mirror mobile (ott-cast-media.ts, ott-link-expiry.ts).
 */

export type DesktopCastDevice = { id: string; name: string };
export type DesktopCastStatus =
  | { state: 'status'; playerState: string; idleReason: string | null; currentTime?: number | null; duration?: number | null }
  | { state: 'volume'; level: number; muted?: boolean }
  | { state: 'closed'; reason: string };
export type DesktopCastResult = { ok: boolean; code?: string; deviceName?: string };

export type DesktopCastBridge = {
  cancel?: () => Promise<DesktopCastResult>;
  onFound?: (cb: (device: DesktopCastDevice & { replaces?: string }) => void) => () => void;
  discover: () => Promise<{ ok: boolean; devices?: DesktopCastDevice[]; code?: string }>;
  start: (
    deviceId: string,
    media: { url: string; fallbackUrl: string | null; title: string; startTime?: number; posterUrl?: string | null },
  ) => Promise<DesktopCastResult>;
  /** seek: seconds; volume: TV level 0–1. */
  control: (action: 'play' | 'pause' | 'stop' | 'seek' | 'volume' | 'mute', value?: number | boolean) => Promise<DesktopCastResult>;
  onStatus: (callback: (status: DesktopCastStatus) => void) => () => void;
};

export function getDesktopCastBridge(): DesktopCastBridge | null {
  if (typeof window === 'undefined') return null;
  const desktop = (window as unknown as { viswamDesktop?: { isDesktopApp?: boolean; cast?: DesktopCastBridge } }).viswamDesktop;
  return desktop?.isDesktopApp && desktop.cast ? desktop.cast : null;
}

/** posterUrl: the video's thumbnail, shown on the TV while it loads or is paused. */
export type CastUrls = { url: string; fallbackUrl: string | null; posterUrl?: string | null };

type StreamUrls = {
  castUrl?: string | null;
  mp4Url?: string | null;
  mp4Urls?: string[] | null;
  hlsUrl?: string | null;
  nativePlaybackUrl?: string | null;
  thumbnailUrl?: string | null;
};

function isHls(url: string): boolean {
  return /\.m3u8(\?|$)/i.test(url) || /playlist\.m3u8/i.test(url);
}

/** A TV can't send the app's login token or run the Bunny iframe player. */
function isCastable(url: string): boolean {
  const lower = url.toLowerCase();
  if (!lower.startsWith('https://')) return false;
  if (lower.includes('iframe.mediadelivery.net') || lower.includes('player.mediadelivery.net') || lower.includes('/embed/')) return false;
  if (lower.includes('/content-download?') || /\/api\/(student|teacher|admin)\//.test(lower)) return false;
  return !/\/play_(240|360|480|1080)p\.mp4/.test(lower);
}

function castScore(url: string): number {
  const lower = url.toLowerCase();
  if (/\/play_720p\.mp4/.test(lower)) return 0;
  if (lower.includes('.mp4') || lower.includes('/original') || lower.includes('play_')) return 1;
  if (lower.includes('.b-cdn.net') || lower.includes('cdn.viswam.com')) return 2;
  if (lower.includes('mediadelivery.net/')) return 3;
  if (lower.includes('/uploads/')) return 4;
  if (isHls(url)) return 5;
  return 6;
}

/** Best direct HTTPS media URL for the TV, plus the HLS playlist as a fallback when the pick isn't HLS. */
export function pickDesktopCastUrls(payload: StreamUrls | null | undefined): CastUrls | null {
  if (!payload) return null;
  const candidates = [payload.castUrl, ...(payload.mp4Urls || []), payload.mp4Url, payload.hlsUrl, payload.nativePlaybackUrl]
    .map((u) => String(u || '').trim())
    .filter(isCastable);
  if (candidates.length === 0) return null;
  const url = Array.from(new Set(candidates)).sort((a, b) => castScore(a) - castScore(b))[0];
  const hls = String(payload.hlsUrl || '').trim();
  const fallbackUrl = !isHls(url) && hls && isCastable(hls) ? hls : null;
  const thumb = String(payload.thumbnailUrl || '').trim();
  return { url, fallbackUrl, posterUrl: /^https:\/\//i.test(thumb) ? thumb : null };
}

/** NEW-CAST-01: replay this much on each hand-off (PC to TV and back) so nothing is missed; our choice, like the Cast receiver rule of rewinding 5-10 s on resume. */
export const CAST_HANDOFF_REWIND_S = 5;

/** Where the TV is now: its last reported time plus the time since, while it plays. */
export function tvPositionNow(
  last: { currentTime: number; at: number; playing: boolean; duration: number | null },
  now = Date.now(),
): number {
  const moved = last.playing ? (now - last.at) / 1000 : 0;
  const pos = Math.max(0, last.currentTime + moved);
  return last.duration ? Math.min(last.duration, pos) : pos;
}

export const LINK_REFRESH_MARGIN_MS = 10 * 60 * 1000;

/** Bunny signed links carry `expires=<unix seconds>`; renew before casting when one is about to lapse. */
export function signedLinkExpiresSoon(url: string | null | undefined, now = Date.now()): boolean {
  const match = /[?&]expires=(\d{9,})(?:&|$)/.exec(String(url || ''));
  if (!match) return false;
  return Number(match[1]) * 1000 - now < LINK_REFRESH_MARGIN_MS;
}

/** Same short codes and wording as mobile (C-03), plus the Windows-only scan/firewall case. */
export const DESKTOP_CAST_ERROR_TEXT: Record<string, string> = {
  NO_DEVICES:
    'No TV found. Check that the TV (smart TV, Chromecast or Google TV) is switched on and on the same Wi‑Fi as this PC, and allow SkillHour through Windows Firewall when asked.',
  DISCOVERY_FAILED:
    "Couldn't search for TVs. Allow SkillHour through Windows Firewall (private networks), then try again.",
  CONNECT_FAILED: "Couldn't connect to the TV. Check that the TV and this PC are on the same Wi‑Fi.",
  LOAD_FAILED: "The TV couldn't start this video. Check that the TV and this PC are on the same Wi‑Fi.",
  TV_ERROR: 'The TV reported a playback error.',
  LINK_EXPIRED: "The video link expired and couldn't be renewed. Close the video and start it again.",
  CASTING_DISABLED: "Casting is not enabled for your school.",
};

export function desktopCastErrorText(code: string): string {
  return DESKTOP_CAST_ERROR_TEXT[code] || DESKTOP_CAST_ERROR_TEXT.LOAD_FAILED;
}

export function mergeCastDevices(local: (DesktopCastDevice & { verifiedDeviceId?: string })[],
  registered: { deviceId: string; deviceName: string }[]) {
  const seen = new Set(local.map(d => d.verifiedDeviceId).filter(Boolean));
  const choices: DesktopCastDevice[] = [...local];
  for (const d of registered) {
    if (!d.deviceId || seen.has(d.deviceId)) continue;
    seen.add(d.deviceId);
    choices.push({ id: 'cloud:' + d.deviceId, name: d.deviceName });
  }
  return choices;
}

export function needsCastRefresh(media: CastUrls) {
  return signedLinkExpiresSoon(media.url) || signedLinkExpiresSoon(media.fallbackUrl);
}
