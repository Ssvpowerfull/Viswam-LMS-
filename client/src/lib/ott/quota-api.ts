import { API_BASE_URL } from "@/lib/api-config";
import { withCacheBust } from "@/lib/cache-bust";
import type { VideoForAccess } from "@/lib/ott-restrictions";

export const DEFAULT_SCHOOL_MONTHLY_DOWNLOAD_GB = 10;

export type OttDeliveryMode = "download" | "stream" | "hybrid";

export type OttStreamPayload = {
  /** Direct media URLs a TV can load (server-picked castUrl first). */
  castUrl?: string | null;
  mp4Url?: string | null;
  mp4Urls?: string[] | null;
  contentId: string;
  title: string;
  playbackUrl: string;
  hlsUrl?: string | null;
  nativePlaybackUrl?: string | null;
  viewsUsed?: number;
  maxViews?: number | null;
  viewsRemaining?: number | null;
};

export const VIEW_LIMIT_USER_MESSAGE =
  "View limit reached. Download this video to watch offline, or contact your administrator.";

export function isViewLimitReached(code?: string | null, message?: string | null): boolean {
  const c = String(code || "").toUpperCase();
  if (c === "VIEW_LIMIT_REACHED" || c === "VIEW_LIMIT") return true;
  return /view limit reached/i.test(String(message || ""));
}

export function viewLimitToast(code?: string | null, message?: string | null): {
  title: string;
  description: string;
} {
  if (isViewLimitReached(code, message)) {
    return {
      title: "View limit reached",
      description: String(message || "").trim() || VIEW_LIMIT_USER_MESSAGE,
    };
  }
  return {
    title: "Cannot play video",
    description: String(message || "").trim() || "Streaming is unavailable.",
  };
}

export function isOttStreamLimitReached(video: {
  viewsUsed?: number | null;
  maxViews?: number | null;
  viewsRemaining?: number | null;
}): boolean {
  if (video.viewsRemaining === 0) return true;
  if (video.maxViews != null && Number(video.viewsUsed) >= video.maxViews) return true;
  return false;
}

export type SchoolOttQuota = {
  monthKey: string;
  schoolMonthlyDownloadGB: number;
  userMonthlyDownloadGB?: number;
  perUserMonthlyDownloadGB?: number;
  schoolAggregateBytesUsed?: number;
  schoolBytesUsed: number;
  schoolBytesRemaining: number;
  schoolBytesCap?: number | null;
  peakUserBytesUsed?: number;
  peakQuotaUsedPercent?: number;
  activeDownloadUsers?: number;
  downloadsEnabled?: boolean;
  streamingEnabled?: boolean;
  ottMode?: "download" | "stream" | "hybrid";
  /** School setting; blocks screenshots and recording on supported devices. */
  screenProtectionEnabled?: boolean;
  /** Independent school casting permission. Missing values keep the previous protection-off rule. */
  allowCastingEnabled?: boolean;
  maxVideoViews?: number | null;
  delivery?: {
    mode?: "download" | "stream" | "hybrid";
    streamingEnabled?: boolean;
    downloadsEnabled?: boolean;
  };
  canDownloadMore?: boolean;
  defaultStudentMonthlyDownloadGB?: number | null;
  teacherBytesUsed?: number;
  adminBytesUsed?: number;
};

function authHeaders(): HeadersInit {
  const token = localStorage.getItem("authToken");
  return {
    Authorization: `Bearer ${token || ""}`,
    "Content-Type": "application/json",
  };
}

function ottGet(path: string): Promise<Response> {
  return fetch(`${API_BASE_URL}${withCacheBust(path)}`, {
    headers: authHeaders(),
    cache: "no-store",
  });
}

export function formatOttBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

export function quotaUsedPercent(quota: SchoolOttQuota): number {
  // School overview (no single school-wide cap): use peak per-user utilization.
  if (quota.schoolBytesCap === null) {
    return Math.min(100, Number(quota.peakQuotaUsedPercent) || 0);
  }
  const cap =
    quota.schoolBytesCap ??
    (quota.schoolMonthlyDownloadGB > 0 ? quota.schoolMonthlyDownloadGB * 1024 ** 3 : 0);
  if (!cap) return 0;
  return Math.min(100, (quota.schoolBytesUsed / cap) * 100);
}

/** Flatten nested `delivery` flags from the quota API (matches mobile ott-api). */
export function normalizeOttQuota(raw: SchoolOttQuota | null): SchoolOttQuota | null {
  if (!raw) return null;
  const delivery = raw.delivery || {};
  return {
    ...raw,
    ottMode: (raw.ottMode || delivery.mode) as OttDeliveryMode | undefined,
    streamingEnabled: raw.streamingEnabled ?? delivery.streamingEnabled,
    downloadsEnabled: raw.downloadsEnabled ?? delivery.downloadsEnabled,
  };
}

export function resolveOttMode(quota: SchoolOttQuota | null): OttDeliveryMode {
  const normalized = normalizeOttQuota(quota);
  const explicit = normalized?.ottMode;
  if (explicit === "download" || explicit === "stream" || explicit === "hybrid") {
    return explicit;
  }

  const streamOn = normalized?.streamingEnabled !== false;
  const downloadOn = normalized?.downloadsEnabled !== false;
  if (streamOn && !downloadOn) return "stream";
  if (downloadOn && !streamOn) return "download";
  if (streamOn && downloadOn) return "hybrid";
  return "download";
}

/** Whether the school plan allows streaming on this device. */
export function ottShowStream(quota: SchoolOttQuota | null): boolean {
  const mode = resolveOttMode(quota);
  if (mode === "download") return false;
  return normalizeOttQuota(quota)?.streamingEnabled !== false;
}

/** Whether the school plan allows downloads on this device. */
export function ottShowDownload(quota: SchoolOttQuota | null): boolean {
  const mode = resolveOttMode(quota);
  if (mode === "stream") return false;
  return normalizeOttQuota(quota)?.downloadsEnabled !== false;
}

/** Fix broken CDN URLs (e.g. https://https://host) from legacy server env. */
export function normalizeOttDownloadUrl(url: string): string {
  let raw = String(url || "").trim();
  if (!raw) return "";
  raw = raw.replace(/^https?:\/\/https:\/\//i, "https://");
  raw = raw.replace(/^https?:\/\/http:\/\//i, "http://");
  if (raw.startsWith("//")) raw = `https:${raw}`;
  if (!/^https?:\/\//i.test(raw)) {
    return raw.startsWith("/") ? `${API_BASE_URL}${raw}` : `${API_BASE_URL}/${raw}`;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.hostname === "https" || parsed.hostname === "http") return "";
    return parsed.href;
  } catch {
    return raw;
  }
}

export function resolveOttDownloadHref(url: string): string {
  return normalizeOttDownloadUrl(url);
}

/** School admin — read-only monthly usage. */
export async function fetchAdminSchoolOttQuota(): Promise<SchoolOttQuota | null> {
  const res = await ottGet("/api/admin/ott/quota");
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function fetchAdminOttDownloads(): Promise<OttDownloadRecord[]> {
  const res = await ottGet("/api/admin/ott/downloads");
  if (!res.ok) return [];
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : [];
}

export async function fetchAdminDesktopAppInfo(): Promise<DesktopAppInfo | null> {
  const res = await fetch(`${API_BASE_URL}/api/admin/ott/desktop-app`, { headers: authHeaders() });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function requestAdminOttDownload(contentId: string): Promise<{
  ok: boolean;
  message?: string;
  data?: {
    alreadyDownloaded?: boolean;
    downloadUrl?: string;
    bytes?: number;
    title?: string;
  };
}> {
  const res = await fetch(`${API_BASE_URL}/api/admin/ott/downloads/request`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Download not allowed" };
  return { ok: true, data: json.data };
}

export async function confirmAdminOttDownload(
  contentId: string,
  bytes: number,
): Promise<{ ok: boolean; message?: string; quota?: SchoolOttQuota | null }> {
  const res = await fetch(`${API_BASE_URL}/api/admin/ott/downloads/confirm`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId, bytes }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Could not confirm download" };
  return { ok: true, quota: json.data?.quota || null };
}

export function mapOttRowsToAccessVideos(rows: unknown[]): VideoForAccess[] {
  return (Array.isArray(rows) ? rows : []).map((row) => {
    const v = row as {
      _id?: string;
      title?: string;
      classNumber?: string;
      subject?: { name?: string; classNumber?: string };
    };
    return {
      _id: String(v._id || ""),
      title: v.title || "Untitled",
      classNumber:
        v.classNumber != null && String(v.classNumber).trim() !== ""
          ? String(v.classNumber).trim()
          : v.subject?.classNumber,
      subject: v.subject,
    };
  });
}

/** Super admin — OTT videos licensed for a school (product + class scope). */
export async function fetchSchoolOttAccessVideos(
  schoolId: string,
): Promise<{ videos: VideoForAccess[]; message?: string }> {
  const res = await fetch(`${API_BASE_URL}/api/super-admin/ott/schools/${schoolId}/access-videos`, {
    headers: authHeaders(),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { videos: [], message: json.message || "Failed to load school OTT videos" };
  }
  return {
    videos: mapOttRowsToAccessVideos(json.data || []),
    message: json.message,
  };
}

export async function requestTeacherOttStream(contentId: string): Promise<{
  ok: boolean;
  data?: OttStreamPayload;
  message?: string;
  code?: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/ott/stream/request`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, message: json.message, code: json.code || json.error };
  }
  return { ok: true, data: json.data };
}

export async function confirmTeacherOttStreamStart(
  contentId: string,
): Promise<OttStreamConfirmResult | null> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/ott/stream/start`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  return (json.data as OttStreamConfirmResult) || null;
}

export async function requestAdminOttStream(contentId: string): Promise<{
  ok: boolean;
  data?: OttStreamPayload;
  message?: string;
  code?: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/admin/ott/stream/request`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, message: json.message, code: json.code || json.error };
  }
  return { ok: true, data: json.data };
}

export async function confirmAdminOttStreamStart(
  contentId: string,
): Promise<OttStreamConfirmResult | null> {
  const res = await fetch(`${API_BASE_URL}/api/admin/ott/stream/start`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  return (json.data as OttStreamConfirmResult) || null;
}

/** Super admin — per-school usage. */
export async function fetchSuperAdminSchoolOttQuota(schoolId: string): Promise<SchoolOttQuota | null> {
  const res = await fetch(`${API_BASE_URL}/api/super-admin/ott/schools/${schoolId}/quota`, {
    headers: authHeaders(),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

/** Super admin — reset counted downloads for current month. */
export async function resetSuperAdminSchoolOttQuota(
  schoolId: string,
): Promise<{ ok: boolean; message?: string; quota?: SchoolOttQuota | null }> {
  const res = await fetch(`${API_BASE_URL}/api/super-admin/ott/schools/${schoolId}/quota/reset`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Reset failed" };
  return {
    ok: true,
    message: json.message,
    quota: json.data?.quota || null,
  };
}

export type TeacherOttVideo = {
  id?: string;
  classLabel?: string;
  durationSeconds?: number;
  _id: string;
  title: string;
  chapter?: string;
  description?: string;
  size?: number;
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
  thumbnailUrl?: string;
  duration?: number;
  viewsUsed?: number;
  maxViews?: number | null;
  viewsRemaining?: number | null;
};

export type OttStreamConfirmResult = {
  contentId: string;
  totalViews: number;
  maxViews: number | null;
  viewsRemaining: number | null;
};

export type OttDownloadRecord = {
  _id: string;
  contentId: string;
  title?: string;
  bytes: number;
  monthKey: string;
  createdAt?: string;
};

/** @deprecated use OttDownloadRecord */
export type TeacherOttDownload = OttDownloadRecord;

export type DesktopAppInfo = {
  available: boolean;
  downloadUrl: string;
  fileName: string;
  description: string;
};

/** Teacher portal — school monthly GB usage (read-only). */
export async function fetchTeacherOttQuota(): Promise<SchoolOttQuota | null> {
  const res = await ottGet("/api/teacher/ott/quota");
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function fetchTeacherOttCatalog(): Promise<TeacherOttVideo[]> {
  const res = await ottGet("/api/teacher/ott/catalog");
  if (!res.ok) return [];
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : [];
}

export async function fetchTeacherOttDownloads(): Promise<TeacherOttDownload[]> {
  const res = await ottGet("/api/teacher/ott/downloads");
  if (!res.ok) return [];
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : [];
}

export async function fetchDesktopAppInfo(): Promise<DesktopAppInfo | null> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/ott/desktop-app`, { headers: authHeaders() });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function requestTeacherOttDownload(contentId: string): Promise<{
  ok: boolean;
  message?: string;
  data?: {
    alreadyDownloaded?: boolean;
    downloadUrl?: string;
    bytes?: number;
    title?: string;
  };
}> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/ott/downloads/request`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Download not allowed" };
  return { ok: true, data: json.data };
}

export async function confirmTeacherOttDownload(
  contentId: string,
  bytes: number,
): Promise<{ ok: boolean; message?: string; quota?: SchoolOttQuota | null }> {
  const res = await fetch(`${API_BASE_URL}/api/teacher/ott/downloads/confirm`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId, bytes }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Could not confirm download" };
  return { ok: true, quota: json.data?.quota || null };
}

/** Student — monthly GB usage (read-only). */
export async function fetchStudentOttQuota(): Promise<SchoolOttQuota | null> {
  const res = await ottGet("/api/student/ott/quota");
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function fetchStudentOttDownloads(): Promise<OttDownloadRecord[]> {
  const res = await fetch(`${API_BASE_URL}/api/student/ott/downloads`, { headers: authHeaders() });
  if (!res.ok) return [];
  const json = await res.json();
  const rows = Array.isArray(json.data) ? json.data : [];
  return rows.map((row: OttDownloadRecord & { _id?: string }) => ({
    ...row,
    contentId: String(row.contentId || row._id || ""),
  }));
}

export async function requestStudentOttDownload(contentId: string): Promise<{
  ok: boolean;
  message?: string;
  data?: {
    alreadyDownloaded?: boolean;
    downloadUrl?: string;
    bytes?: number;
    title?: string;
  };
}> {
  const res = await fetch(`${API_BASE_URL}/api/student/ott/downloads/request`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Download not allowed" };
  return { ok: true, data: json.data };
}

export async function confirmStudentOttDownload(
  contentId: string,
  bytes: number,
): Promise<{ ok: boolean; message?: string; quota?: SchoolOttQuota | null }> {
  const res = await fetch(`${API_BASE_URL}/api/student/ott/downloads/confirm`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId, bytes }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Could not confirm download" };
  return { ok: true, quota: json.data?.quota || null };
}

export async function requestStudentOttStream(contentId: string): Promise<{
  ok: boolean;
  data?: OttStreamPayload;
  message?: string;
  code?: string;
}> {
  const res = await fetch(`${API_BASE_URL}/api/student/ott/stream/request`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, message: json.message, code: json.code || json.error };
  }
  return { ok: true, data: json.data };
}

export async function authorizeOttCast(
  audience: "student" | "teacher" | "admin",
  contentId?: string | null,
): Promise<{ ok: boolean; message?: string; code?: string }> {
  try {
    const res = await fetch(`${API_BASE_URL}/api/${audience}/ott/cast/authorize`, {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ contentId: contentId || undefined }),
    });
    const json = await res.json().catch(() => ({}));
    if (!res.ok || json?.data?.allowCastingEnabled !== true) {
      return { ok: false, message: json.message || "Casting is not enabled for your school.", code: json.code || json.error };
    }
    return { ok: true };
  } catch {
    return { ok: false, message: "Casting is not enabled for your school.", code: "CASTING_DISABLED" };
  }
}

/** S-02: re-signs the links of a view started in the last 8 h; never counts or checks a view. */
export async function refreshOttStream(
  audience: "student" | "teacher" | "admin",
  contentId: string,
): Promise<{ ok: boolean; data?: OttStreamPayload; message?: string; code?: string }> {
  const res = await fetch(`${API_BASE_URL}/api/${audience}/ott/stream/refresh`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, message: json.message, code: json.code || json.error };
  }
  return { ok: true, data: json.data };
}

export async function confirmStudentOttStreamStart(
  contentId: string,
): Promise<OttStreamConfirmResult | null> {
  const res = await fetch(`${API_BASE_URL}/api/student/ott/stream/start`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ contentId }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return null;
  return (json.data as OttStreamConfirmResult) || null;
}

/** Student OTT catalog — same videos as mobile OttNativeApp browse tab. */
export async function fetchStudentOttCatalog(): Promise<TeacherOttVideo[]> {
  const res = await fetch(
    `${API_BASE_URL}/api/student/vishwam-edu-content?type=Video&channel=ott`,
    { headers: authHeaders() },
  );
  if (!res.ok) return [];
  const json = await res.json();
  const list = Array.isArray(json.data) ? json.data : [];
  return list.map((row: Record<string, unknown>) => {
    const subject = row.subject as { name?: string; classNumber?: string } | undefined;
    return {
      _id: String(row._id || ""),
      title: String(row.title || "Untitled"),
      chapter: String(row.chapter || "").trim() || undefined,
      description: String(row.description || ""),
      size: Number(row.size) || 0,
      classNumber:
        row.classNumber != null
          ? String(row.classNumber)
          : subject?.classNumber != null
            ? String(subject.classNumber)
            : "",
      subjectName: subject?.name || "General",
      productCode: String(row.productCode || ""),
      thumbnailUrl: String(row.thumbnailUrl || ""),
      duration: Number(row.duration) || 0,
    };
  });
}

export type OttUsageDownloadItem = {
  contentId: string;
  title: string;
  bytes: number;
  monthKey: string;
  downloadedAt: string | null;
};

export type OttUsageStreamItem = {
  contentId: string;
  title: string;
  viewsUsed: number;
  maxViews: number | null;
  viewsRemaining: number | null;
  lastViewedAt: string | null;
};

export type OttUsageReport = {
  role: string;
  userId: string;
  quota: SchoolOttQuota | null;
  downloads: {
    monthKey: string;
    monthBytes: number;
    allTimeBytes: number;
    count: number;
    monthCount: number;
    items: OttUsageDownloadItem[];
  };
  streams: {
    maxViewsPerVideo: number | null;
    totalViews: number;
    count: number;
    items: OttUsageStreamItem[];
  };
};

export type SchoolUserOttUsageRow = {
  userId: string;
  role: string;
  name: string;
  email: string;
  monthBytes: number;
  monthDownloadCount: number;
  allTimeBytes: number;
  allTimeDownloadCount: number;
  totalStreamViews: number;
  videosStreamed: number;
};

function usagePath(audience: "student" | "teacher" | "admin"): string {
  if (audience === "teacher") return "/api/teacher/ott/usage";
  if (audience === "admin") return "/api/admin/ott/usage";
  return "/api/student/ott/usage";
}

export async function fetchOttUsage(
  audience: "student" | "teacher" | "admin" = "student",
): Promise<OttUsageReport | null> {
  const res = await ottGet(usagePath(audience));
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function fetchAdminSchoolUsersOttUsage(): Promise<{
  monthKey: string;
  users: SchoolUserOttUsageRow[];
} | null> {
  const res = await fetch(`${API_BASE_URL}/api/admin/ott/usage/users`, { headers: authHeaders() });
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export type OttQuotaResetRequest = {
  _id: string;
  schoolId: string;
  schoolName: string;
  monthKey: string;
  status: "pending" | "approved" | "rejected";
  message?: string;
  requestedByRole: "admin" | "teacher";
  requestedByName?: string;
  requestedByEmail?: string;
  reviewedAt?: string | null;
  reviewNote?: string;
  createdAt?: string;
};

function quotaResetRequestPath(audience: "admin" | "teacher"): string {
  return audience === "teacher"
    ? "/api/teacher/ott/quota-reset-request"
    : "/api/admin/ott/quota-reset-request";
}

export async function fetchOttQuotaResetRequest(
  audience: "admin" | "teacher" = "admin",
): Promise<OttQuotaResetRequest | null> {
  const res = await ottGet(quotaResetRequestPath(audience));
  if (!res.ok) return null;
  const json = await res.json();
  return json.data || null;
}

export async function submitOttQuotaResetRequest(
  audience: "admin" | "teacher" = "admin",
  message?: string,
): Promise<{ ok: boolean; message?: string; data?: OttQuotaResetRequest | null }> {
  const res = await fetch(`${API_BASE_URL}${quotaResetRequestPath(audience)}`, {
    method: "POST",
    headers: authHeaders(),
    body: JSON.stringify({ message: message || "" }),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Request failed" };
  return { ok: true, message: json.message, data: json.data || null };
}

export async function fetchSuperAdminOttQuotaResetRequests(
  status: "pending" | "approved" | "rejected" | "all" = "pending",
): Promise<OttQuotaResetRequest[]> {
  const res = await fetch(
    `${API_BASE_URL}/api/super-admin/ott/quota-reset-requests?status=${encodeURIComponent(status)}`,
    { headers: authHeaders() },
  );
  if (!res.ok) return [];
  const json = await res.json();
  return Array.isArray(json.data) ? json.data : [];
}

export async function approveSuperAdminOttQuotaResetRequest(
  requestId: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/super-admin/ott/quota-reset-requests/${requestId}/approve`,
    { method: "POST", headers: authHeaders(), body: JSON.stringify({}) },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Approve failed" };
  return { ok: true, message: json.message };
}

export async function rejectSuperAdminOttQuotaResetRequest(
  requestId: string,
  reviewNote?: string,
): Promise<{ ok: boolean; message?: string }> {
  const res = await fetch(
    `${API_BASE_URL}/api/super-admin/ott/quota-reset-requests/${requestId}/reject`,
    {
      method: "POST",
      headers: authHeaders(),
      body: JSON.stringify({ reviewNote: reviewNote || "" }),
    },
  );
  const json = await res.json().catch(() => ({}));
  if (!res.ok) return { ok: false, message: json.message || "Reject failed" };
  return { ok: true, message: json.message };
}
