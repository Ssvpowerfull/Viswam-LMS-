import { API_BASE_URL, apiFetch } from "@/lib/api-config";

/** Server-side reporting timezone default (matches the backend constant). */
export const MODULE_USAGE_REPORT_TIMEZONE = "Asia/Kolkata";

export type ModuleUsageRoleFilter = "all" | "student" | "teacher" | "admin" | "super-admin";

export type ModuleUsageDatePreset = "today" | "week" | "month" | "custom";

export type ModuleUsageFilters = {
  from: string;
  to: string;
  schoolId?: string;
  role?: ModuleUsageRoleFilter;
  moduleId?: string;
  search?: string;
};

export type ModuleUsageModuleRow = {
  platformSeconds?: { mobile: number; desktop: number; web: number; unknown: number };
  moduleId: string;
  moduleName: string;
  totalActiveSeconds: number;
  totalActiveMinutes: number;
  formattedDuration: string;
  sessionCount: number;
  percentageOfTrackedTime: number;
  activeUsers: number;
};

export type ModuleUsageSummary = {
  from: string;
  to: string;
  timezone: string;
  totalActiveSeconds: number;
  totalActiveMinutes: number;
  formattedDuration: string;
  activeUsers: number;
  avgSecondsPerActiveUser: number;
  avgFormattedDurationPerActiveUser: string;
  mostUsedModule: ModuleUsageModuleRow | null;
  modules: ModuleUsageModuleRow[];
  availableModules: { moduleId: string; moduleName: string }[];
};

export type ModuleUsageUserModuleRow = {
  moduleId: string;
  moduleName: string;
  totalActiveSeconds: number;
  totalActiveMinutes: number;
  formattedDuration: string;
  sessionCount: number;
  percentageOfTrackedTime: number;
};

export type ModuleUsageUserRow = {
  platformSeconds?: { mobile: number; desktop: number; web: number; unknown: number };
  userId: string;
  fullName: string;
  username: string;
  email: string;
  userRole: string;
  schoolId: string;
  schoolName: string;
  totalActiveSeconds: number;
  totalActiveMinutes: number;
  formattedDuration: string;
  sessionCount: number;
  lastActiveAt: string | null;
  mostUsedModule: ModuleUsageUserModuleRow | null;
  modules: ModuleUsageUserModuleRow[];
};

export type ModuleUsageUsersReport = {
  from: string;
  to: string;
  timezone: string;
  totalActiveSeconds: number;
  formattedDuration: string;
  count: number;
  limit: number;
  users: ModuleUsageUserRow[];
};

export type ModuleUsageSessionRow = {
  clientPlatform?: string;
  sessionId: string;
  moduleId: string;
  moduleName: string;
  dayKey: string;
  startedAt: string;
  endedAt: string | null;
  activeSeconds: number;
  formattedDuration: string;
  status: string;
  endReason: string | null;
  tabId: string;
  clientId: string;
};

export type ModuleUsageUserDetail = {
  from: string;
  to: string;
  timezone: string;
  user: {
    userId: string;
    fullName: string;
    username: string;
    email: string;
    userRole: string;
    schoolName: string;
  } | null;
  totalActiveSeconds: number;
  formattedDuration: string;
  mostUsedModule: ModuleUsageModuleRow | null;
  modules: ModuleUsageModuleRow[];
  days: {
    dayKey: string;
    moduleId: string;
    moduleName: string;
    totalActiveSeconds: number;
    formattedDuration: string;
    sessionCount: number;
  }[];
  sessions: ModuleUsageSessionRow[];
};

function toQuery(filters: ModuleUsageFilters, extra: Record<string, string> = {}): string {
  const params = new URLSearchParams({
    from: filters.from,
    to: filters.to,
    timezone: MODULE_USAGE_REPORT_TIMEZONE,
    ...extra,
  });
  if (filters.schoolId && filters.schoolId !== "all") params.set("schoolId", filters.schoolId);
  if (filters.role && filters.role !== "all") params.set("role", filters.role);
  if (filters.moduleId && filters.moduleId !== "all") params.set("moduleId", filters.moduleId);
  if (filters.search?.trim()) params.set("search", filters.search.trim());
  return params.toString();
}

/** When nobody has time yet, still list registered modules at 0s.
 * If a module filter is active, only pad that module (Abacus = family). */
export function moduleUsageRowsForDisplay(
  summary: ModuleUsageSummary | null,
  filterModuleId?: string,
): ModuleUsageModuleRow[] {
  const tracked = summary?.modules || [];
  if (tracked.length) return tracked;

  const available = summary?.availableModules || [];
  const filter = String(filterModuleId || "all").trim();
  const abacusFamily = new Set(["abacus", "abacus-digital", "abacus-physical", "abacus-all"]);
  const pad = available.filter((m) => {
    if (!filter || filter === "all") return true;
    if (filter === "abacus" || filter === "abacus-all") return abacusFamily.has(m.moduleId);
    return m.moduleId === filter;
  });

  return pad.map((m) => ({
    moduleId: m.moduleId,
    moduleName: m.moduleName,
    totalActiveSeconds: 0,
    totalActiveMinutes: 0,
    formattedDuration: "0s",
    sessionCount: 0,
    percentageOfTrackedTime: 0,
    activeUsers: 0,
  }));
}

export function isAbortLike(err: unknown, signal?: AbortSignal): boolean {
  if (signal?.aborted) return true;
  const name = err && typeof err === "object" ? String((err as { name?: string }).name || "") : "";
  return name === "AbortError" || name === "CanceledError";
}

async function readJson<T>(res: Response, fallback: string): Promise<T> {
  const payload = await res.json().catch(() => ({}));
  if (!res.ok || payload?.success === false) {
    throw new Error(payload?.message || fallback);
  }
  return payload.data as T;
}

export async function fetchModuleUsageSummary(
  filters: ModuleUsageFilters,
  signal?: AbortSignal,
): Promise<ModuleUsageSummary> {
  const res = await apiFetch(`/api/super-admin/module-usage/summary?${toQuery(filters)}`, { signal });
  return readJson<ModuleUsageSummary>(res, "Could not load module usage summary");
}

export type ModuleUsageSchoolOption = {
  schoolId: string;
  name: string;
  schoolCode: string;
};

export async function fetchModuleUsageSchools(
  signal?: AbortSignal,
): Promise<ModuleUsageSchoolOption[]> {
  const res = await apiFetch("/api/super-admin/module-usage/schools", { signal });
  const data = await readJson<{ schools: ModuleUsageSchoolOption[] }>(res, "Could not load schools");
  return data.schools || [];
}

export async function fetchModuleUsageUsers(
  filters: ModuleUsageFilters,
  limit = 100,
  signal?: AbortSignal,
): Promise<ModuleUsageUsersReport> {
  const qs = toQuery(filters, { limit: String(limit) });
  const res = await apiFetch(`/api/super-admin/module-usage/users?${qs}`, { signal });
  return readJson<ModuleUsageUsersReport>(res, "Could not load module usage by user");
}

export async function fetchModuleUsageUserDetail(
  userId: string,
  filters: ModuleUsageFilters,
  signal?: AbortSignal,
): Promise<ModuleUsageUserDetail> {
  const res = await apiFetch(
    `/api/super-admin/module-usage/users/${encodeURIComponent(userId)}?${toQuery(filters)}`,
    { signal },
  );
  return readJson<ModuleUsageUserDetail>(res, "Could not load this user's module usage");
}

/** Server-rendered CSV — same filters as the on-screen report. */
export async function fetchModuleUsageExportCsv(
  filters: ModuleUsageFilters,
  groupBy: "module" | "user",
): Promise<string> {
  const qs = toQuery(filters, { groupBy });
  const token = localStorage.getItem("authToken");
  const res = await fetch(`${API_BASE_URL}/api/super-admin/module-usage/export?${qs}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    cache: "no-store",
  });
  if (!res.ok) {
    const payload = await res.json().catch(() => ({}));
    throw new Error(payload?.message || "Could not export module usage");
  }
  return res.text();
}

// ------------------------------------------------------------------ date presets

function toDayKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

/** Today / this week (Mon-start) / this month, in the viewer's local calendar. */
export function rangeForPreset(preset: ModuleUsageDatePreset): { from: string; to: string } {
  const now = new Date();
  const today = toDayKey(now);
  if (preset === "week") {
    const start = new Date(now);
    const weekday = (start.getDay() + 6) % 7; // Monday = 0
    start.setDate(start.getDate() - weekday);
    return { from: toDayKey(start), to: today };
  }
  if (preset === "month") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { from: toDayKey(start), to: today };
  }
  return { from: today, to: today };
}

export function formatRangeLabel(from: string, to: string): string {
  return from === to ? from : `${from} → ${to}`;
}

export function modulePlatformDurations(row: { totalActiveSeconds: number; platformSeconds?: ModuleUsageModuleRow['platformSeconds'] }): string {
  const p = row.platformSeconds;
  return `Mobile ${formatModuleUsageDuration(p?.mobile || 0)} · Desktop ${formatModuleUsageDuration(p?.desktop || 0)} · Web ${formatModuleUsageDuration(p?.web || 0)} · Unspecified ${formatModuleUsageDuration(p?.unknown ?? row.totalActiveSeconds)}`;
}

/** "3h 00m" / "1h 35m" / "45m" — matches the backend formatter. */
export function formatModuleUsageDuration(totalSeconds: number): string {
  const secs = Math.max(0, Math.round(Number(totalSeconds) || 0));
  const hours = Math.floor(secs / 3600);
  const minutes = Math.floor((secs % 3600) / 60);
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, "0")}m`;
  if (minutes > 0) return `${minutes}m`;
  return `${secs}s`;
}
