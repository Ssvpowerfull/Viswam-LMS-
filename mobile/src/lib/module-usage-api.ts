import AsyncStorage from '@react-native-async-storage/async-storage';
import { API_BASE_URL, fetchWithTimeout, getToken } from '@/src/lib/api';
import { MODULE_USAGE_DEFAULTS, resolveClientTimezone } from '@/src/lib/module-registry';

const CLIENT_ID_KEY = 'viswamModuleUsageClientId';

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
  status: 'active' | 'ended' | 'expired';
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
  status: 'active' | 'ended' | 'expired';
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
  status: 'active' | 'ended' | 'expired';
  endReason: string | null;
  dayKey: string;
  timezone: string;
  creditedSeconds: number;
  sessionActiveSeconds: number;
  dailyActiveSeconds: number;
  dailyFormattedDuration: string;
};

export type ModuleUsageEndReason =
  | 'navigation'
  | 'hidden'
  | 'idle'
  | 'logout'
  | 'timeout'
  | 'refresh'
  | 'midnight'
  | 'heartbeat-timeout'
  | 'superseded'
  | 'manual';

let clientIdMem: string | null = null;

export function randomId(prefix: string): string {
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}-${rand}`;
}

/** Stable per-install id (survives restarts). */
export async function getModuleUsageClientId(): Promise<string> {
  if (clientIdMem) return clientIdMem;
  try {
    const existing = await AsyncStorage.getItem(CLIENT_ID_KEY);
    if (existing) {
      clientIdMem = existing;
      return existing;
    }
  } catch {
    /* fall through */
  }
  const created = randomId('client');
  clientIdMem = created;
  try {
    await AsyncStorage.setItem(CLIENT_ID_KEY, created);
  } catch {
    /* still usable in-memory this process */
  }
  return created;
}

async function postJson<T>(path: string, body: unknown, signal?: AbortSignal): Promise<T> {
  const token = await getToken();
  const res = await fetchWithTimeout(
    `${API_BASE_URL}${path}`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
      signal,
    },
    8_000,
  );
  const payload = (await res.json().catch(() => ({}))) as {
    success?: boolean;
    message?: string;
    code?: string;
    data?: T;
  };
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
    '/api/module-usage/start',
    { ...input, clientPlatform: 'mobile', timezone: input.timezone || resolveClientTimezone() },
    signal,
  );
}

export function heartbeatModuleUsage(
  input: { sessionId: string; tabId: string; seq: number; active: boolean },
  signal?: AbortSignal,
): Promise<ModuleUsageHeartbeatResponse> {
  return postJson<ModuleUsageHeartbeatResponse>('/api/module-usage/heartbeat', input, signal);
}

export function endModuleUsage(
  input: { sessionId: string; tabId: string; endReason: ModuleUsageEndReason },
  signal?: AbortSignal,
): Promise<ModuleUsageEndResponse> {
  return postJson<ModuleUsageEndResponse>('/api/module-usage/end', input, signal);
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
