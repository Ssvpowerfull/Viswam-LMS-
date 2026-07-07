import { API_BASE_URL } from "@/lib/api-config";
import { clearAuthData } from "@/lib/auth-utils";
import { refreshAuthToken } from "@/lib/auth-refresh";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { isViswamNativeShell } from "@/lib/native-shell";

let redirectScheduled = false;
let refreshInFlight: Promise<boolean> | null = null;

function loginPathForCurrentApp(): string {
  return "/signin";
}

function shouldIgnoreUrlForSessionExpiry(urlString: string): boolean {
  try {
    const u = urlString.includes("://") ? new URL(urlString) : new URL(urlString, API_BASE_URL || window.location.origin);
    const p = u.pathname;
    return (
      p === "/api/auth/login" ||
      p === "/api/auth/register" ||
      p === "/api/auth/logout" ||
      p === "/api/auth/refresh" ||
      p.startsWith("/api/portal/")
    );
  } catch {
    return false;
  }
}

function requestHadBearer(input: RequestInfo | URL, init?: RequestInit): boolean {
  const readAuth = (h: Headers): boolean => {
    const v = h.get("Authorization") || h.get("authorization");
    return typeof v === "string" && v.startsWith("Bearer ");
  };

  if (typeof input === "object" && input instanceof Request) {
    const merged = new Headers(input.headers);
    if (init?.headers) {
      const extra = new Headers(init.headers as HeadersInit);
      extra.forEach((value, key) => merged.set(key, value));
    }
    return readAuth(merged);
  }

  const headers = new Headers(init?.headers as HeadersInit | undefined);
  return readAuth(headers);
}

function resolveUrlString(input: RequestInfo | URL, init?: RequestInit): string {
  if (typeof input === "string") {
    return input.startsWith("http") ? input : `${API_BASE_URL}${input.startsWith("/") ? "" : "/"}${input}`;
  }
  if (input instanceof URL) return input.href;
  if (typeof input === "object" && input instanceof Request) return input.url;
  return "";
}

function onAuthRoute(): boolean {
  if (typeof window === "undefined") return false;
  const path = window.location.pathname;
  return (
    path === "/" ||
    path === "/login" ||
    path === "/signin" ||
    path === "/complete-profile" ||
    path.startsWith("/auth/")
  );
}

function redirectToCompleteProfile(): void {
  if (typeof window === "undefined") return;
  if (window.location.pathname === "/complete-profile") return;
  window.location.replace("/complete-profile");
}

function notifyNativeShellLogout(): void {
  try {
    const w = window as Window & {
      ReactNativeWebView?: { postMessage: (msg: string) => void };
    };
    w.ReactNativeWebView?.postMessage(
      JSON.stringify({ type: "viswam-native-logout", reason: "session" }),
    );
  } catch {
    /* ignore */
  }
}

function silentLogoutRedirect(): void {
  if (redirectScheduled || onAuthRoute()) return;
  redirectScheduled = true;
  clearAuthData();

  // Native app (APK/iOS webview): tell the shell to open native login, and also
  // move the webview to an auth URL so onNavigationStateChange can catch it.
  if (isViswamNativeShell()) {
    notifyNativeShellLogout();
    window.location.replace("/auth/login?reason=session");
    return;
  }

  // Desktop EXE: reload at `/` (primary login route) — avoids blank /signin reload issues.
  if (isDesktopApp()) {
    window.location.href = "/";
    return;
  }
  window.location.replace(loginPathForCurrentApp());
}

function invalidTokenMessage(text: string): boolean {
  const t = text.toLowerCase();
  return t.includes("invalid token") || t.includes("tokenexpirederror") || t.includes("jwt expired");
}

async function tryRefreshBeforeLogout(): Promise<boolean> {
  if (refreshInFlight) return refreshInFlight;
  refreshInFlight = refreshAuthToken().finally(() => {
    refreshInFlight = null;
  });
  return refreshInFlight;
}

function isAuthRetry(init?: RequestInit): boolean {
  const headers = new Headers(init?.headers as HeadersInit | undefined);
  return headers.get("X-Auth-Retry") === "1";
}

function withAuthRetry(init?: RequestInit): RequestInit {
  const headers = new Headers(init?.headers as HeadersInit | undefined);
  headers.set("X-Auth-Retry", "1");
  return { ...init, headers };
}

/**
 * When a request was made with a Bearer token and the server rejects it as auth failure,
 * clear session and go to login without surfacing an API error toast.
 */
export function installAuthFetchInterceptor(): void {
  if (typeof window === "undefined") return;
  const w = window as Window & { __viswamLmsAuthFetchPatched?: boolean };
  if (w.__viswamLmsAuthFetchPatched) return;
  w.__viswamLmsAuthFetchPatched = true;

  const nativeFetch = window.fetch.bind(window);

  window.fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const response = await nativeFetch(input, init);
    const url = resolveUrlString(input, init);
    const hadBearer = requestHadBearer(input, init);
    const retried = isAuthRetry(init);

    if (!hadBearer || shouldIgnoreUrlForSessionExpiry(url)) {
      return response;
    }

    if (response.status === 401 && !retried) {
      const body = await response.clone().json().catch(() => ({} as { code?: string }));
      if (body?.code === "SESSION_SUPERSEDED") {
        silentLogoutRedirect();
        return response;
      }
      const refreshed = await tryRefreshBeforeLogout();
      if (refreshed) {
        return nativeFetch(input, withAuthRetry(init));
      }
      silentLogoutRedirect();
      return response;
    }

    if (response.status === 403) {
      const body = await response.clone().json().catch(() => ({} as { code?: string }));
      if (body?.code === "PROFILE_INCOMPLETE") {
        redirectToCompleteProfile();
        return response;
      }
    }

    if (response.status === 400) {
      const text = await response.clone().text().catch(() => "");
      if (invalidTokenMessage(text)) {
        if (!retried) {
          const refreshed = await tryRefreshBeforeLogout();
          if (refreshed) {
            return nativeFetch(input, withAuthRetry(init));
          }
        }
        silentLogoutRedirect();
      }
    }

    return response;
  };
}
