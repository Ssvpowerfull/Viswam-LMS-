import { API_BASE_URL, apiFetch, getMediaBaseUrl } from "@/lib/api-config";

export type DailyDoseDetailField = {
  label: string;
  details: string;
};

export type DailyDoseEntry = {
  id: string;
  type: "word" | "question";
  publishDate: string;
  heading?: string;
  word?: string;
  detailFields?: DailyDoseDetailField[];
  question?: string;
  answer?: string;
  thinkSeconds?: number;
  isActive: boolean;
  queueOrder?: number;
  slotStartsAt?: string | null;
  slotEndsAt?: string | null;
  secondsUntilNext?: number;
  updatedAt?: string;
};

export type TodayDailyDose = {
  publishDate: string;
  word: DailyDoseEntry | null;
  question: (DailyDoseEntry & { answer?: string }) | null;
  secondsUntilNext?: number;
  nextRotationAt?: string | null;
};

export type DailyDoseFetchError =
  | "not_found"
  | "unauthorized"
  | "network"
  | "unknown";

export async function fetchTodayDailyDose(opts?: {
  type?: "word" | "question";
  revealAnswer?: boolean;
}): Promise<{ data: TodayDailyDose | null; error?: DailyDoseFetchError }> {
  const params = new URLSearchParams();
  if (opts?.type) params.set("type", opts.type);
  if (opts?.revealAnswer) params.set("reveal", "1");
  const qs = params.toString();
  try {
    const res = await apiFetch(`/api/daily-dose/today${qs ? `?${qs}` : ""}`);
    const json = await res.json().catch(() => ({}));
    if (res.status === 401) return { data: null, error: "unauthorized" };
    if (res.status === 404) return { data: null, error: "not_found" };
    if (!res.ok || !json.success) return { data: null, error: "unknown" };
    return { data: json.data as TodayDailyDose };
  } catch {
    return { data: null, error: "network" };
  }
}

/** Human-readable API target (for error messages in desktop vs mobile debugging). */
export function dailyDoseApiLabel(): string {
  if (API_BASE_URL) return API_BASE_URL.replace(/\/$/, "");
  if (typeof window !== "undefined") {
    const direct = window.viswamDesktop?.apiDirectUrl?.trim();
    if (direct) return direct.replace(/\/$/, "");
  }
  return getMediaBaseUrl().replace(/\/$/, "") || "API server";
}

export async function listDailyDoseEntries(type?: "word" | "question"): Promise<DailyDoseEntry[]> {
  const params = type ? `?type=${encodeURIComponent(type)}` : "";
  const res = await apiFetch(`/api/super-admin/daily-dose${params}`);
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) return [];
  return (json.data || []) as DailyDoseEntry[];
}

export async function saveDailyDoseEntry(
  payload: Partial<DailyDoseEntry> & { type: "word" | "question"; publishDate?: string },
): Promise<DailyDoseEntry | null> {
  const res = await apiFetch("/api/super-admin/daily-dose", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) return null;
  return json.data as DailyDoseEntry;
}

export async function deleteDailyDoseEntry(id: string): Promise<boolean> {
  const res = await apiFetch(`/api/super-admin/daily-dose/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  const json = await res.json().catch(() => ({}));
  return Boolean(res.ok && json.success);
}

export function todayDateKey(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export async function downloadDailyDoseCsvTemplate(type: "word" | "question"): Promise<void> {
  const res = await apiFetch(`/api/super-admin/daily-dose/csv-template?type=${type}`);
  if (!res.ok) return;
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `daily-dose-${type}-template.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export async function uploadDailyDoseCsv(
  type: "word" | "question",
  file: File,
): Promise<{ ok: boolean; count?: number; message?: string }> {
  const token = localStorage.getItem("authToken");
  const form = new FormData();
  form.append("file", file);
  const base = API_BASE_URL || "";
  const res = await fetch(`${base}/api/super-admin/daily-dose/upload-csv?type=${type}`, {
    method: "POST",
    headers: token ? { Authorization: `Bearer ${token}` } : {},
    body: form,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.success) {
    return { ok: false, message: json.message || "Upload failed" };
  }
  return { ok: true, count: Array.isArray(json.data) ? json.data.length : 0, message: json.message };
}
