import { PRODUCT_NAME } from '@/lib/brand';
import { getUser, getUserIdFromAuthToken } from '@/lib/auth-utils';
import {
  normalizeOttAccountId,
  resolveOttOfflineScope,
  type OttOfflineRole,
} from '@/lib/ott-offline-scope';

export type OttDesktopScope = 'admin' | 'teacher' | 'student' | string;

export type DesktopOfflineOttFile = {
  contentId: string;
  localPath: string;
  title: string;
  bytes: number;
  downloadedAt: string;
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
};

export type DesktopDownloadMeta = {
  classNumber?: string;
  subjectName?: string;
  productCode?: string;
};

export type OttDownloadProgress = {
  contentId: string;
  received: number;
  total: number;
  percent: number;
  title?: string;
};

export type DesktopOttOffline = {
    list: (scope?: string) => Promise<DesktopOfflineOttFile[]>;
    get: (scope: string, contentId: string) => Promise<DesktopOfflineOttFile | null>;
    download: (
      scope: string,
      contentId: string,
      remoteUrl: string,
      title: string,
      authToken: string,
      meta?: DesktopDownloadMeta,
    ) => Promise<DesktopOfflineOttFile>;
    cancel: (scope: string, contentId: string) => Promise<boolean>;
    getPlaybackUrl: (scope: string, contentId: string) => Promise<string | null>;
    startCast?: (scope: string, contentId: string) => Promise<string | null>;
    stopCast?: () => Promise<boolean>;
    getStorageStats: (scope?: string) => Promise<{ count: number; bytes: number }>;
    delete: (scope: string, contentId: string) => Promise<boolean>;
    onProgress: (callback: (data: OttDownloadProgress) => void) => () => void;
};

export function isDesktopOttAvailable(): boolean {
  return Boolean(typeof window !== 'undefined' && window.viswamDesktop?.ottOffline);
}

export function formatDesktopOttBytes(bytes: number): string {
  if (!bytes || bytes < 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

/** Resolve the storage scope for the signed-in account (matches mobile OttDownloadsLibrary). */
export function getResolvedDesktopOttScope(role: OttOfflineRole = 'teacher'): string {
  return resolveOttOfflineScope(
    role,
    normalizeOttAccountId(getUser()) || getUserIdFromAuthToken() || '',
  );
}

/** Resolve bare role scopes to per-account storage (matches mobile). */
export function normalizeDesktopOfflineScope(scope: OttDesktopScope = 'teacher'): string {
  const raw = String(scope || 'teacher');
  if (!raw.includes(':') && (raw === 'admin' || raw === 'teacher' || raw === 'student')) {
    return getResolvedDesktopOttScope(raw as OttOfflineRole);
  }
  return raw;
}

export async function listDesktopOfflineOtt(
  scope: OttDesktopScope = 'teacher',
): Promise<DesktopOfflineOttFile[]> {
  if (!isDesktopOttAvailable()) return [];
  const resolved = normalizeDesktopOfflineScope(scope);
  return window.viswamDesktop!.ottOffline!.list(resolved);
}

export async function getDesktopOfflineOtt(
  contentId: string,
  scope: OttDesktopScope = 'teacher',
): Promise<DesktopOfflineOttFile | null> {
  if (!isDesktopOttAvailable()) return null;
  return window.viswamDesktop!.ottOffline!.get(normalizeDesktopOfflineScope(scope), contentId);
}

export async function downloadDesktopOfflineOtt(
  contentId: string,
  remoteUrl: string,
  title: string,
  scope: OttDesktopScope = 'teacher',
  meta?: DesktopDownloadMeta,
): Promise<DesktopOfflineOttFile> {
  const token = localStorage.getItem('authToken') || '';
  const resolvedScope = normalizeDesktopOfflineScope(scope);
  return window.viswamDesktop!.ottOffline!.download(
    resolvedScope,
    contentId,
    remoteUrl,
    title,
    token,
    meta,
  ).then((file) => {
    notifyDesktopOttOfflineChanged(resolvedScope);
    return file;
  });
}

export async function cancelDesktopOttDownload(
  contentId: string,
  scope: OttDesktopScope = 'teacher',
): Promise<void> {
  if (!isDesktopOttAvailable()) return;
  await window.viswamDesktop!.ottOffline!.cancel(normalizeDesktopOfflineScope(scope), contentId);
}

export async function startDesktopOfflineCast(
  contentId: string,
  scope: OttDesktopScope = "teacher",
): Promise<string | null> {
  if (!isDesktopOttAvailable()) return null;
  const startCast = window.viswamDesktop!.ottOffline!.startCast;
  if (!startCast) return null;
  return startCast(normalizeDesktopOfflineScope(scope), contentId);
}

export async function stopDesktopOfflineCast(): Promise<void> {
  await window.viswamDesktop?.ottOffline?.stopCast?.();
}

export async function getDesktopOttPlaybackUrl(
  contentId: string,
  scope: OttDesktopScope = 'teacher',
): Promise<string | null> {
  if (!isDesktopOttAvailable()) return null;
  return window.viswamDesktop!.ottOffline!.getPlaybackUrl(normalizeDesktopOfflineScope(scope), contentId);
}

export async function getDesktopOttStorageStats(
  scope: OttDesktopScope = 'teacher',
): Promise<{ count: number; bytes: number }> {
  if (!isDesktopOttAvailable()) return { count: 0, bytes: 0 };
  return window.viswamDesktop!.ottOffline!.getStorageStats(normalizeDesktopOfflineScope(scope));
}

export async function refreshDesktopOfflineOtt(
  scope: OttDesktopScope = 'teacher',
): Promise<DesktopOfflineOttFile[]> {
  return listDesktopOfflineOtt(scope);
}

export async function deleteDesktopOfflineOtt(
  contentId: string,
  scope: OttDesktopScope = 'teacher',
): Promise<boolean> {
  if (!isDesktopOttAvailable()) return false;
  const resolvedScope = normalizeDesktopOfflineScope(scope);
  const ok = await window.viswamDesktop!.ottOffline!.delete(resolvedScope, contentId);
  if (ok) notifyDesktopOttOfflineChanged(resolvedScope);
  return ok;
}

export function subscribeDesktopOttProgress(
  callback: (data: OttDownloadProgress) => void,
): () => void {
  if (!isDesktopOttAvailable()) return () => {};
  return window.viswamDesktop!.ottOffline!.onProgress(callback);
}

export const DESKTOP_OTT_OFFLINE_CHANGED = "viswam-desktop-ott-offline-changed";

export function notifyDesktopOttOfflineChanged(scope?: OttDesktopScope): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent(DESKTOP_OTT_OFFLINE_CHANGED, { detail: { scope: scope || "teacher" } }),
  );
}

export function promptOttInAppOnly(toast: (opts: {
  title: string;
  description: string;
  variant?: 'destructive';
}) => void): void {
  toast({
    title: 'In-app download only',
    description:
      `Use the ${PRODUCT_NAME} Windows desktop app (.exe) or Android app to save and watch videos offline. Close the browser tab and open SkillHour from your desktop shortcut.`,
  });
}
