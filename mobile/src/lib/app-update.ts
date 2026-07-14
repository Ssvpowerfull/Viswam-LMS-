import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { API_BASE_URL } from '@/src/lib/api';

/** Keep in sync with `app.config.ts` → android.package */
export const ANDROID_PLAY_STORE_PACKAGE = 'com.akhilesh26.viswamlms';

export const ANDROID_PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${ANDROID_PLAY_STORE_PACKAGE}`;

/** Minimum interval between background resume checks. */
export const RELEASE_CHECK_RESUME_INTERVAL_MS = 5 * 60 * 1000;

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
    const res = await fetch(url);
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
}> {
  return fetchReleaseCheck(getReleasePlatform(), getInstalledAppVersion());
}
