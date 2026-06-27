import { API_BASE_URL } from "@/lib/api-config";
import { clearAuthData } from "@/lib/auth-utils";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { isViswamNativeShell } from "@/lib/native-shell";

let redirectScheduled = false;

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
    path.startsWith("/auth/")
  );
}

function silentLogoutRedirect(): void {
  // Native app injects JWT — don't replace WebView with web /signin on API errors.
  if (isViswamNativeShell()) return;
  if (redirectScheduled || onAuthRoute()) return;
  redirectScheduled = true;
  clearAuthData();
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

    if (!hadBearer || shouldIgnoreUrlForSessionExpiry(url)) {
      return response;
    }

    if (response.status === 401) {
      silentLogoutRedirect();
      return response;
    }

    if (response.status === 400) {
      const text = await response.clone().text().catch(() => "");
      if (invalidTokenMessage(text)) {
        silentLogoutRedirect();
      }
    }

    return response;
  };
}
