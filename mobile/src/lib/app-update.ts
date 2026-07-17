import Constants from 'expo-constants';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { API_BASE_URL, fetchWithTimeout } from '@/src/lib/api';

/** Keep in sync with `app.config.ts` → android.package */
export const ANDROID_PLAY_STORE_PACKAGE = 'com.akhilesh26.viswamlms';

export const ANDROID_PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PLAY_STORE_PACKAGE}`;

/** Minimum interval between background resume checks. */
export const RELEASE_CHECK_RESUME_INTERVAL_MS = 5 * 60 * 1000;

const RELEASE_CHECK_CACHE_KEY = 'app_release_check_cache_v1';

export type ReleasePlatform = 'android' | 'ios' | 'desktop';

export type ReleaseCheck = {
  platform: ReleasePlatform;
  currentVersion: string;
  latestVersion: string;
  minimumVersion: string;
  forceUpdate: boolean;
  updateRequired: boolean;
  updateRecommended: boolean;
  message: string;
  updateUrl: string;
};

export function getInstalledAppVersion(): string {
  const native = (Constants as { nativeAppVersion?: string }).nativeAppVersion;
  if (native) return String(native);
  const fromConfig = Constants.expoConfig?.version;
  if (fromConfig) return String(fromConfig);
  return '0.0.0';
}

export function resolveUpdateUrl(
  platform: ReleasePlatform,
  updateUrl: string | undefined | null,
): string {
  const trimmed = String(updateUrl || '').trim();
  if (trimmed) return trimmed;
  if (platform === 'android') return ANDROID_PLAY_STORE_URL;
  return '';
}

export function getReleasePlatform(): ReleasePlatform {
  if (Platform.OS === 'ios') return 'ios';
  if (Platform.OS === 'android') return 'android';
  return 'android';
}

export async function fetchReleaseCheck(
  platform: ReleasePlatform,
  version: string,
): Promise<{ ok: boolean; data?: ReleaseCheck; message?: string }> {
  const qs = new URLSearchParams({
    platform,
    version,
  });
  const url = `${API_BASE_URL}/api/app/release-check?${qs.toString()}`;
  try {
    const res = await fetchWithTimeout(url, {}, 10_000);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      return {
        ok: false,
        message: json?.message || `Release check failed (${res.status})`,
      };
    }
    return { ok: true, data: json.data as ReleaseCheck };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : 'Network error',
    };
  }
}

export async function checkInstalledAppRelease(): Promise<{
  ok: boolean;
  data?: ReleaseCheck;
  message?: string;
  fromCache?: boolean;
}> {
  const platform = getReleasePlatform();
  const version = getInstalledAppVersion();
  const res = await fetchReleaseCheck(platform, version);
  if (res.ok && res.data) {
    await saveCachedReleaseCheck(res.data);
    return res;
  }

  const cached = await loadCachedReleaseCheck();
  if (cached?.updateRequired) {
    return { ok: true, data: cached, fromCache: true };
  }

  return res;
}

type CachedReleaseCheck = ReleaseCheck & { cachedAt: number };

export async function loadCachedReleaseCheck(): Promise<ReleaseCheck | null> {
  try {
    const raw = await AsyncStorage.getItem(RELEASE_CHECK_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedReleaseCheck;
    if (!parsed || typeof parsed !== 'object') return null;
    const { cachedAt: _ignored, ...check } = parsed;
    if (!check.latestVersion || !check.currentVersion) return null;
    return check;
  } catch {
    return null;
  }
}

async function saveCachedReleaseCheck(check: ReleaseCheck): Promise<void> {
  try {
    const payload: CachedReleaseCheck = { ...check, cachedAt: Date.now() };
    await AsyncStorage.setItem(RELEASE_CHECK_CACHE_KEY, JSON.stringify(payload));
  } catch {
    /* ignore */
  }
}
