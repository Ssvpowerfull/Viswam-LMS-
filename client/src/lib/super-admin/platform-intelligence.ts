import { apiFetch } from "@/lib/api-config";

/** A single reported metric — value plus provenance, as built by the backend's
 * `measured()`/`unavailable()` helpers (see backend/services/platformTime.js). */
export type PiMetric<T = unknown> = {
  value: T;
  display: unknown;
  definition?: string;
  source?: string;
  freshness?: string;
  periodLabel?: string;
};

/** Matches backend/services/platformTime.js parseDateRange's accepted `period` values. */
export type PiPeriod = "today" | "7d" | "30d";

export type PlatformIntelligenceReport = {
  title: string;
  range: { start: string; end: string; period: string; label: string };
  snapshot: {
    generatedAt: string;
    generatedAtIst: string;
    reportingTimezone: string;
    totalUsers: PiMetric<number>;
    onlineNow: PiMetric<number>;
    concurrentViewers: PiMetric<number>;
    activeToday: PiMetric<number>;
    institutionsOnboarded: PiMetric<number>;
    dataDelivered: PiMetric<number>;
    availability: PiMetric<string>;
    peakConcurrency: PiMetric<number>;
  };
  users: Record<string, PiMetric>;
  presence: Record<string, PiMetric>;
  playback: Record<string, PiMetric>;
  traffic: Record<string, PiMetric> & { note?: string };
  engagement: Record<string, PiMetric>;
  reliability: Record<string, {
    currentStatus: PiMetric<string>;
    availability: PiMetric;
    responseTime: PiMetric;
    errorOrSuccessRate: PiMetric;
    utilization: PiMetric;
    lastUpdatedAt: string;
    lastUpdatedAtIst?: string;
  } | unknown>;
  capacity: Record<string, PiMetric>;
  institutions: {
    inclusionPolicy: string;
    totalInstitutions: number;
    activeInstitutionsToday: number;
    activeInstitutionsThisWeek: number;
    activeInstitutionsThisMonth: number;
    page: number;
    limit: number;
    totalPages: number;
    institutions: Array<{
      institutionId: string;
      name: string;
      code: string;
      isActive: boolean;
      totalUsers: number;
      onlineUsers: number;
      activeSessions: number;
      watchTimeSeconds: number;
      uniqueWatchers: number;
      downloads: number;
      downloadedBytes: number;
    }>;
  };
  metricDefinitions: Record<string, string>;
};

export function isPiMetric(value: unknown): value is PiMetric {
  return Boolean(value) && typeof value === "object" && "value" in (value as object) && "display" in (value as object);
}

export async function fetchPlatformIntelligenceReport(
  period: PiPeriod,
  signal?: AbortSignal,
): Promise<PlatformIntelligenceReport> {
  const response = await apiFetch(`/api/super-admin/platform-intelligence?period=${period}`, { signal });
  const body = await response.json().catch(() => ({}));
  if (!response.ok || !body.success) {
    throw new Error(body.message || "Could not load platform intelligence");
  }
  return body.data;
}

export function isAbortLike(err: unknown, signal?: AbortSignal): boolean {
  return (err instanceof DOMException && err.name === "AbortError") || Boolean(signal?.aborted);
}

/** "1h 23m", "45s", "—" for null/0. */
export function formatDurationSeconds(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds <= 0) return "0s";
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = Math.floor(seconds % 60);
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

/** "1.2 GB", "340 MB" for byte counts. */
export function formatBytes(bytes: number | null | undefined): string {
  if (bytes == null || !Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let n = bytes;
  let i = 0;
  while (n >= 1024 && i < units.length - 1) {
    n /= 1024;
    i += 1;
  }
  return `${n.toFixed(n < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/** Rendered fallback for a metric's display value: scalars pass through, unavailable metrics show their reason. */
export function displayValue(metric: PiMetric | undefined | null): string {
  if (!metric) return "—";
  if (metric.value == null) return String(metric.display ?? "Not available");
  if (typeof metric.display === "object") return String(metric.value);
  return String(metric.display);
}

/** Human label for a camelCase metric key, e.g. "totalStudents" -> "Total students". */
export function labelizeKey(key: string): string {
  const spaced = key.replace(/([a-z0-9])([A-Z])/g, "$1 $2");
  return spaced.charAt(0).toUpperCase() + spaced.slice(1).toLowerCase();
}

/** Top-level entries of a report block that are plain scalar metrics — suitable for a generic grid/table. */
export function scalarMetricEntries(block: Record<string, unknown> | undefined | null): Array<[string, PiMetric]> {
  if (!block) return [];
  return Object.entries(block).filter(
    ([, v]) => isPiMetric(v) && (v.value == null || typeof v.value !== "object"),
  ) as Array<[string, PiMetric]>;
}
