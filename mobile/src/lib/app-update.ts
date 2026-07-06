import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { API_BASE_URL } from '@/src/lib/api';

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
  const fromConfig = Constants.expoConfig?.version;
  if (fromConfig) return String(fromConfig);
  const native = (Constants as { nativeAppVersion?: string }).nativeAppVersion;
  if (native) return String(native);
  return '0.0.0';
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
