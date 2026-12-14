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
 * - Expo Go / __DEV__: NEVER use the production VPS (OMR routes are not deployed there).
 *   Prefer Metro LAN host, then a private LAN URL from .env.
 *   Set EXPO_PUBLIC_FORCE_REMOTE_API=1 only when you intentionally want production.
 * - Production builds: use env or fallback as-is.
 */
export function resolveDevBaseUrl(
  envValue: string | undefined,
  fallback: string,
  defaultPort: number,
): string {
  const trimmed = envValue?.trim().replace(/\/$/, '');
  const forceRemote = process.env.EXPO_PUBLIC_FORCE_REMOTE_API === '1';
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  const devHost = isDev ? getExpoDevHost() : null;

  const portFromEnv = (): number => {
    if (!trimmed) return defaultPort;
    try {
      const url = new URL(trimmed);
      if (url.port) return Number(url.port) || defaultPort;
    } catch {
      /* keep defaultPort */
    }
    return defaultPort;
  };

  const isProdFallbackHost = (urlStr: string): boolean => {
    try {
      const host = new URL(urlStr).hostname;
      return host === '68.183.90.4' || host === '206.189.179.75';
    } catch {
      return false;
    }
  };

  // Dev rule: phone talks to the same machine Metro is on — never the VPS.
  if (isDev && !forceRemote) {
    if (devHost) {
      return `http://${devHost}:${portFromEnv()}`;
    }
    // Metro host missing (rare) — still refuse production so OMR does not 404 silently.
    if (trimmed && !isProdFallbackHost(trimmed)) {
      try {
        const url = new URL(trimmed.includes('://') ? trimmed : `http://${trimmed}`);
        if (isPrivateLanHost(url.hostname)) {
          return url.toString().replace(/\/$/, '');
        }
        return trimmed;
      } catch {
        /* fall through */
      }
    }
    // eslint-disable-next-line no-console
    console.warn(
      '[api] Dev API host unresolved — set EXPO_PUBLIC_API_URL to http://<your-pc-lan-ip>:5000 and restart Metro with -c',
    );
    return `http://127.0.0.1:${defaultPort}`;
  }

  // HUI-021: release builds talk to the API over HTTPS only; a plain-HTTP value falls back to the HTTPS default.
  const releaseUrl = trimmed || fallback.replace(/\/$/, '');
  if (!releaseUrl.startsWith('https://') && fallback.startsWith('https://')) {
    // eslint-disable-next-line no-console
    console.error(`[api] Refusing non-HTTPS API URL in a release build: ${releaseUrl}`);
    return fallback.replace(/\/$/, '');
  }
  return releaseUrl;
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
