import { PRODUCT_NAME } from '@/lib/brand';

export type OttDesktopScope = 'admin' | 'teacher' | 'student' | string;

export type DesktopOfflineOttFile = {
  contentId: string;
  localPath: string;
  title: string;
  bytes: number;
  downloadedAt: string;
};

export type OttDownloadProgress = {
  contentId: string;
  received: number;
  total: number;
  percent: number;
};

declare global {
  interface Window {
    viswamDesktop?: {
      isDesktopApp?: boolean;
      ottOffline?: {
        list: (scope?: string) => Promise<DesktopOfflineOttFile[]>;
        get: (scope: string, contentId: string) => Promise<DesktopOfflineOttFile | null>;
        download: (
          scope: string,
          contentId: string,
          remoteUrl: string,
          title: string,
          authToken: string,
        ) => Promise<DesktopOfflineOttFile>;
        getPlaybackUrl: (scope: string, contentId: string) => Promise<string | null>;
        getStorageStats: (scope?: string) => Promise<{ count: number; bytes: number }>;
        delete: (scope: string, contentId: string) => Promise<boolean>;
        onProgress: (callback: (data: OttDownloadProgress) => void) => () => void;
      };
    };
  }
}

export function isDesktopOttAvailable(): boolean {
  return Boolean(
    typeof window !== 'undefined' && window.viswamDesktop?.isDesktopApp && window.viswamDesktop?.ottOffline,
  );
}

export async function listDesktopOfflineOtt(
  scope: OttDesktopScope = 'teacher',
): Promise<DesktopOfflineOttFile[]> {
  if (!isDesktopOttAvailable()) return [];
  return window.viswamDesktop!.ottOffline!.list(scope);
}

export async function getDesktopOfflineOtt(
  contentId: string,
  scope: OttDesktopScope = 'teacher',
): Promise<DesktopOfflineOttFile | null> {
  if (!isDesktopOttAvailable()) return null;
  return window.viswamDesktop!.ottOffline!.get(scope, contentId);
}

export async function downloadDesktopOfflineOtt(
  contentId: string,
  remoteUrl: string,
  title: string,
  scope: OttDesktopScope = 'teacher',
): Promise<DesktopOfflineOttFile> {
  const token = localStorage.getItem('authToken') || '';
  return window.viswamDesktop!.ottOffline!.download(scope, contentId, remoteUrl, title, token);
}

export async function getDesktopOttPlaybackUrl(
  contentId: string,
  scope: OttDesktopScope = 'teacher',
): Promise<string | null> {
  if (!isDesktopOttAvailable()) return null;
  return window.viswamDesktop!.ottOffline!.getPlaybackUrl(scope, contentId);
}

export async function getDesktopOttStorageStats(
  scope: OttDesktopScope = 'teacher',
): Promise<{ count: number; bytes: number }> {
  if (!isDesktopOttAvailable()) return { count: 0, bytes: 0 };
  return window.viswamDesktop!.ottOffline!.getStorageStats(scope);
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
  return window.viswamDesktop!.ottOffline!.delete(scope, contentId);
}

export function subscribeDesktopOttProgress(
  callback: (data: OttDownloadProgress) => void,
): () => void {
  if (!isDesktopOttAvailable()) return () => {};
  return window.viswamDesktop!.ottOffline!.onProgress(callback);
}

export function promptOttInAppOnly(toast: (opts: {
  title: string;
  description: string;
  variant?: 'destructive';
}) => void): void {
  toast({
    title: 'In-app download only',
    description:
      `Install the ${PRODUCT_NAME} desktop app or use the mobile app to save and watch videos inside the app — like Netflix downloads.`,
  });
}
