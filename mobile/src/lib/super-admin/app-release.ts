import { saFetch } from '@/src/lib/super-admin/fetch';

export type PlatformReleaseConfig = {
  latestVersion: string;
  minimumVersion: string;
  forceUpdate: boolean;
  updateUrl: string;
  message: string;
};

export type AppReleaseConfig = {
  android: PlatformReleaseConfig;
  ios: PlatformReleaseConfig;
  desktop: PlatformReleaseConfig;
  updatedAt?: string | null;
};

const emptyPlatform = (): PlatformReleaseConfig => ({
  latestVersion: '1.0.0',
  minimumVersion: '1.0.0',
  forceUpdate: false,
  updateUrl: '',
  message: 'A new version is available. Please update to continue using the app.',
});

function normalizePlatform(raw: unknown): PlatformReleaseConfig {
  if (!raw || typeof raw !== 'object') return emptyPlatform();
  const r = raw as Partial<PlatformReleaseConfig>;
  return {
    latestVersion: String(r.latestVersion || '1.0.0'),
    minimumVersion: String(r.minimumVersion || '1.0.0'),
    forceUpdate: Boolean(r.forceUpdate),
    updateUrl: String(r.updateUrl || ''),
    message: String(r.message || emptyPlatform().message),
  };
}

function normalizeConfig(raw: unknown): AppReleaseConfig {
  const r = raw && typeof raw === 'object' ? (raw as Partial<AppReleaseConfig>) : {};
  return {
    android: normalizePlatform(r.android),
    ios: normalizePlatform(r.ios),
    desktop: normalizePlatform(r.desktop),
    updatedAt: r.updatedAt ?? null,
  };
}

export async function fetchAppReleaseConfig(): Promise<{
  ok: boolean;
  data: AppReleaseConfig;
  message?: string;
}> {
  const res = await saFetch<Partial<AppReleaseConfig>>('/api/super-admin/app-release');
  if (!res.ok) {
    return { ok: false, data: normalizeConfig(null), message: res.message };
  }
  return { ok: true, data: normalizeConfig(res.data) };
}

export async function saveAppReleaseConfig(
  payload: AppReleaseConfig,
): Promise<{ ok: boolean; data?: AppReleaseConfig; message?: string }> {
  const res = await saFetch<Partial<AppReleaseConfig>>('/api/super-admin/app-release', {
    method: 'PUT',
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    return { ok: false, message: res.message };
  }
  return { ok: true, data: normalizeConfig(res.data) };
}
