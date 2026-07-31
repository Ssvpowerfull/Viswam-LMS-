import Constants from 'expo-constants';

function hostFromUri(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = String(raw).trim();
  if (!trimmed) return null;

  // debuggerHost / hostUri style: "192.168.0.170:8081"
  if (!trimmed.includes('://')) {
    const host = trimmed.split(':')[0]?.trim();
    if (!host || host === 'localhost' || host === '127.0.0.1') return null;
    return host;
  }

  try {
    const url = new URL(trimmed);
    const host = url.hostname?.trim();
    if (!host || host === 'localhost' || host === '127.0.0.1') return null;
    return host;
  } catch {
    return null;
  }
}

/** Host Metro/Expo Go uses to reach your dev machine (e.g. 192.168.0.221 from debuggerHost). */
export function getExpoDevHost(): string | null {
  const candidates = [
    Constants.expoGoConfig?.debuggerHost,
    Constants.expoConfig?.hostUri,
    (Constants as { hostingOnline?: boolean; experienceUrl?: string }).experienceUrl,
    (Constants.manifest2 as { extra?: { expoGo?: { debuggerHost?: string } } } | null)?.extra
      ?.expoGo?.debuggerHost,
    (Constants.manifest as { debuggerHost?: string; hostUri?: string } | null)?.debuggerHost,
    (Constants.manifest as { debuggerHost?: string; hostUri?: string } | null)?.hostUri,
  ];

  for (const raw of candidates) {
    const host = hostFromUri(raw ?? null);
    if (host) return host;
  }
  return null;
}

export function isPrivateLanHost(host: string): boolean {
  return (
    host === 'localhost' ||
    host === '127.0.0.1' ||
    /^192\.168\./.test(host) ||
    /^10\./.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\./.test(host)
  );
}

/**
 * Resolve a dev API/web URL without editing .env when your PC LAN IP changes.
 * - Expo Go + LAN: uses the same host Metro connected on, keeps port from env or default.
 * - Production / remote hosts in .env: left unchanged.
 */
export function resolveDevBaseUrl(
  envValue: string | undefined,
  fallback: string,
  defaultPort: number,
): string {
  const trimmed = envValue?.trim().replace(/\/$/, '');
  const devHost = __DEV__ ? getExpoDevHost() : null;

  if (devHost) {
    if (trimmed) {
      try {
        const url = new URL(trimmed);
        if (isPrivateLanHost(url.hostname)) {
          url.hostname = devHost;
          return url.toString().replace(/\/$/, '');
        }
        return trimmed;
      } catch {
        return trimmed;
      }
    }
    return `http://${devHost}:${defaultPort}`;
  }

  if (trimmed) return trimmed;
  return fallback.replace(/\/$/, '');
}

/**
 * Web client URL for WebView screens (super-admin subscriptions, content studio, etc.).
 * Defaults to production Vercel even in Expo Go - local Vite (5173) is opt-in only.
 */
export function resolveWebAppBaseUrl(envValue: string | undefined, fallback: string): string {
  const trimmed = envValue?.trim().replace(/\/$/, '');
  if (!trimmed) {
    return fallback.replace(/\/$/, '');
  }

  const devHost = __DEV__ ? getExpoDevHost() : null;
  if (devHost) {
    try {
      const url = new URL(trimmed);
      if (isPrivateLanHost(url.hostname)) {
        url.hostname = devHost;
        return url.toString().replace(/\/$/, '');
      }
    } catch {
      return trimmed;
    }
  }

  return trimmed;
}
