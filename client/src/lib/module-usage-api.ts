import { API_BASE_URL } from "@/lib/api-config";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { MODULE_USAGE_DEFAULTS, resolveClientTimezone } from "@/lib/module-registry";

const CLIENT_ID_KEY = "viswamModuleUsageClientId";

export type ModuleUsageConfig = {
  heartbeatSeconds: number;
  maxCreditSeconds: number;
  leaseSeconds: number;
  idleThresholdSeconds: number;
};

export type ModuleUsageStartResponse = ModuleUsageConfig & {
  sessionId: string;
  moduleId: string;
  moduleName: string;
  status: "active" | "ended" | "expired";
  /** false when another live tab already owns this user + module. */
  owned: boolean;
  ownerTabId: string;
  startedAt: string;
  dayKey: string;
  timezone: string;
  serverTime: string;
  sessionActiveSeconds: number;
  dailyActiveSeconds: number;
  dailyFormattedDuration: string;
};

export type ModuleUsageHeartbeatResponse = ModuleUsageConfig & {
  sessionId: string;
  moduleId: string;
  moduleName: string;
  status: "active" | "ended" | "expired";
  dayKey: string;
  timezone: string;
  serverTime: string;
  sessionActiveSeconds: number;
  dailyActiveSeconds: number;
  dailyFormattedDuration: string;
  accepted?: boolean;
  reason?: string;
  creditedSeconds?: number;
  ownerTabId?: string;
};

export type ModuleUsageEndResponse = {
  sessionId: string;
  moduleId: string;
  moduleName: string;
  status: "active" | "ended" | "expired";
  endReason: string | null;
  dayKey: string;
  timezone: string;
  creditedSeconds: number;
  sessionActiveSeconds: number;
  dailyActiveSeconds: number;
  dailyFormattedDuration: string;
};

export type ModuleUsageEndReason =
  | "navigation"
  | "hidden"
  | "idle"
  | "logout"
  | "timeout"
  | "refresh"
  | "midnight"
  | "heartbeat-timeout"
  | "superseded"
  | "manual";

export type ModuleUsageRangeRow = {
  moduleId: string;
  moduleName: string;
  totalActiveSeconds: number;
  totalActiveMinutes: number;
  formattedDuration: string;
  sessionCount: number;
  percentageOfTrackedTime: number;
};

export type ModuleUsageRange = {
  from: string;
  to: string;
  timezone: string;
  totalActiveSeconds: number;
  totalActiveMinutes: number;
  formattedDuration: string;
  modules: ModuleUsageRangeRow[];
  mostUsedModule: ModuleUsageRangeRow | null;
};

function authToken(): string | null {
  try {
    return localStorage.getItem("authToken");
  } catch {
    return null;
  }
}

/** Stable per-browser installation id (survives reloads, unique per profile). */
export function getModuleUsageClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY);
    if (existing) return existing;
    const created = randomId("client");
    localStorage.setItem(CLIENT_ID_KEY, created);
    return created;
  } catch {
    return randomId("client");
  }
}

export function randomId(prefix: string): string {
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

async function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const token = authToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: JSON.stringify(body),
    cache: "no-store",
    signal,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload?.success === false) {
    const err = new Error(payload?.message || `Request failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
    };
    err.status = res.status;
    err.code = payload?.code;
    throw err;
  }
  return payload.data as T;
}

async function getJson<T>(path: string, signal?: AbortSignal): Promise<T> {
  const token = authToken();
  const res = await fetch(`${API_BASE_URL}${path}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
    signal,
  });
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload?.success === false) {
    throw new Error(payload?.message || `Request failed (${res.status})`);
  }
  return payload.data as T;
}

export function startModuleUsage(
  input: {
    moduleId: string;
    clientId: string;
    tabId: string;
    idempotencyKey: string;
    timezone?: string;
  },
  signal?: AbortSignal,
): Promise<ModuleUsageStartResponse> {
  return postJson<ModuleUsageStartResponse>(
    "/api/module-usage/start",
    { ...input, clientPlatform: isDesktopApp() ? "desktop" : "web", timezone: input.timezone || resolveClientTimezone() },
    signal,
  );
}

export function heartbeatModuleUsage(
  input: { sessionId: string; tabId: string; seq: number; active: boolean },
  signal?: AbortSignal,
): Promise<ModuleUsageHeartbeatResponse> {
  return postJson<ModuleUsageHeartbeatResponse>("/api/module-usage/heartbeat", input, signal);
}

export function endModuleUsage(
  input: { sessionId: string; tabId: string; endReason: ModuleUsageEndReason },
  signal?: AbortSignal,
): Promise<ModuleUsageEndResponse> {
  return postJson<ModuleUsageEndResponse>("/api/module-usage/end", input, signal);
}

/**
 * Best-effort end during unload (tab close, refresh, navigation away).
 *
 * `fetch(..., { keepalive: true })` keeps the Authorization header; the
 * `sendBeacon` fallback cannot set headers, so it carries the token in the body
 * where the route re-verifies it. Correctness never depends on either landing —
 * an un-ended session expires on its heartbeat lease and is credited only
 * through its last valid heartbeat.
 */
export function endModuleUsageOnUnload(input: {
  sessionId: string;
  tabId: string;
  endReason: ModuleUsageEndReason;
}): void {
  const token = authToken();
  if (!token || !input.sessionId) return;
  const url = `${API_BASE_URL}/api/module-usage/end`;

  try {
    const ok = fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(input),
      keepalive: true,
    });
    void ok.catch(() => undefined);
    return;
  } catch {
    /* fall through to sendBeacon */
  }

  try {
    const blob = new Blob([JSON.stringify({ ...input, token })], { type: "application/json" });
    navigator.sendBeacon?.(url, blob);
  } catch {
    /* the heartbeat lease is the real safety net */
  }
}

export function fetchMyModuleUsageToday(signal?: AbortSignal): Promise<ModuleUsageRange> {
  return getJson<ModuleUsageRange>("/api/module-usage/today", signal);
}

export function fetchMyModuleUsageRange(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<ModuleUsageRange> {
  const qs = new URLSearchParams({ from, to, timezone: resolveClientTimezone() });
  return getJson<ModuleUsageRange>(`/api/module-usage/range?${qs.toString()}`, signal);
}

export function fetchMyModuleUsageGrouped(
  from: string,
  to: string,
  signal?: AbortSignal,
): Promise<ModuleUsageRange> {
  const qs = new URLSearchParams({ from, to, timezone: resolveClientTimezone() });
  return getJson<ModuleUsageRange>(`/api/module-usage/grouped-by-module?${qs.toString()}`, signal);
}

export function moduleUsageConfigFrom(
  source: Partial<ModuleUsageConfig> | null | undefined,
): ModuleUsageConfig {
  return {
    heartbeatSeconds: Number(source?.heartbeatSeconds) || MODULE_USAGE_DEFAULTS.heartbeatSeconds,
    maxCreditSeconds: Number(source?.maxCreditSeconds) || MODULE_USAGE_DEFAULTS.maxCreditSeconds,
    leaseSeconds: Number(source?.leaseSeconds) || MODULE_USAGE_DEFAULTS.leaseSeconds,
    idleThresholdSeconds:
      Number(source?.idleThresholdSeconds) || MODULE_USAGE_DEFAULTS.idleThresholdSeconds,
  };
}

/** "3h 00m" / "1h 35m" / "45m" — matches the backend formatter. */
export function formatModuleDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${secs}s`;
}
