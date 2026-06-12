export type TvPlatform = 'samsung' | 'lg' | 'android-tv' | 'browser';

declare global {
  interface Window {
    tizen?: unknown;
    webOS?: { platformBack?: () => void };
    SkillHourTV?: { platform?: TvPlatform };
  }
}

/** Detect TV shell (Tizen, webOS, Android TV WebView, or ?tv=1). */
export function detectTvPlatform(): TvPlatform {
  if (typeof window === 'undefined') return 'browser';
  if (window.SkillHourTV?.platform) return window.SkillHourTV.platform;
  const params = new URLSearchParams(window.location.search);
  const forced = params.get('platform');
  if (forced === 'samsung' || forced === 'lg' || forced === 'android-tv') return forced;
  if (params.get('tv') === '1') return 'browser';
  const ua = navigator.userAgent.toLowerCase();
  if (ua.includes('tizen')) return 'samsung';
  if (ua.includes('web0s') || ua.includes('webos')) return 'lg';
  if (ua.includes('android') && (ua.includes('tv') || ua.includes('aft'))) return 'android-tv';
  return 'browser';
}

export function isTvShell(): boolean {
  if (typeof window === 'undefined') return false;
  if (import.meta.env.VITE_TV_BUILD === 'true') return true;
  const params = new URLSearchParams(window.location.search);
  if (params.get('tv') === '1') return true;
  const platform = detectTvPlatform();
  return platform !== 'browser' || document.documentElement.classList.contains('skillhour-tv');
}

export function tvBack(): void {
  if (typeof window === 'undefined') return;
  if (window.webOS?.platformBack) {
    window.webOS.platformBack();
    return;
  }
  if (window.history.length > 1) {
    window.history.back();
    return;
  }
  window.location.href = '#/tv';
}
