import { API_BASE_URL } from "@/lib/api-config";
import { isDesktopApp } from "@/lib/is-desktop-app";

export type ReleasePlatform = "android" | "ios" | "desktop";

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

declare global {
  interface Window {
    viswamDesktop?: {
      appVersion?: string;
      isDesktopApp?: boolean;
    };
  }
}

export function getInstalledAppVersion(): string {
  if (isDesktopApp() && window.viswamDesktop?.appVersion) {
    return window.viswamDesktop.appVersion;
  }
  return import.meta.env.VITE_APP_VERSION || "1.0.0";
}

export function getReleasePlatform(): ReleasePlatform {
  if (isDesktopApp()) return "desktop";
  const ua = typeof navigator !== "undefined" ? navigator.userAgent : "";
  if (/iPhone|iPad|iPod/i.test(ua)) return "ios";
  if (/Android/i.test(ua)) return "android";
  return "android";
}

export async function fetchReleaseCheck(
  platform: ReleasePlatform,
  version: string,
): Promise<{ ok: boolean; data?: ReleaseCheck; message?: string }> {
  const qs = new URLSearchParams({ platform, version });
  try {
    const res = await fetch(`${API_BASE_URL}/api/app/release-check?${qs}`);
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      return { ok: false, message: json?.message || `Release check failed (${res.status})` };
    }
    return { ok: true, data: json.data as ReleaseCheck };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function fetchAppReleaseConfig(token: string): Promise<{
  ok: boolean;
  data?: AppReleaseConfig;
  message?: string;
}> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/super-admin/app-release`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      return { ok: false, message: json?.message || "Failed to load settings" };
    }
    return { ok: true, data: json.data as AppReleaseConfig };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Network error",
    };
  }
}

export async function saveAppReleaseConfig(
  token: string,
  payload: AppReleaseConfig,
): Promise<{ ok: boolean; data?: AppReleaseConfig; message?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/super-admin/app-release`, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.success === false) {
      return { ok: false, message: json?.message || "Save failed" };
    }
    return { ok: true, data: json.data as AppReleaseConfig };
  } catch (err) {
    return {
      ok: false,
      message: err instanceof Error ? err.message : "Network error",
    };
  }
}
