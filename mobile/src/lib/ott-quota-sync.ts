import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  confirmAdminOttDownload,
  confirmOttDownload,
  confirmTeacherOttDownload,
  type OttAudience,
  type OttQuotaStatus,
} from '@/src/lib/ott-api';
import {
  listOfflineFiles,
  type OttOfflineStorageScope,
} from '@/src/lib/ott-offline';

const QUEUE_KEY = 'viswam_ott_quota_confirm_queue_v1';

type QueuedConfirm = {
  audience: OttAudience;
  contentId: string;
  bytes: number;
  attempts: number;
  updatedAt: string;
};

type QueueMap = Record<string, QueuedConfirm>;

function queueItemKey(audience: OttAudience, contentId: string): string {
  return `${audience}:${contentId}`;
}

async function readQueue(): Promise<QueueMap> {
  try {
    const raw = await AsyncStorage.getItem(QUEUE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as QueueMap;
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

async function writeQueue(map: QueueMap): Promise<void> {
  await AsyncStorage.setItem(QUEUE_KEY, JSON.stringify(map));
}

async function confirmForAudience(
  audience: OttAudience,
  contentId: string,
  bytes: number,
): Promise<{ ok: boolean; quota?: OttQuotaStatus | null }> {
  if (audience === 'admin') {
    const res = await confirmAdminOttDownload(contentId, bytes);
    const quota = (res.data as { data?: { quota?: OttQuotaStatus } } | undefined)?.data?.quota;
    return { ok: Boolean(res.ok), quota: quota ?? null };
  }
  if (audience === 'teacher') {
    const res = await confirmTeacherOttDownload(contentId, bytes);
    const quota = (res.data as { data?: { quota?: OttQuotaStatus } } | undefined)?.data?.quota;
    return { ok: Boolean(res.ok), quota: quota ?? null };
  }
  const res = await confirmOttDownload(contentId, bytes);
  const quota = (res.data as { data?: { quota?: OttQuotaStatus } } | undefined)?.data?.quota;
  return { ok: Boolean(res.ok), quota: quota ?? null };
}

/** Queue a login-linked quota confirm (survives app kill / resume). */
export async function enqueueOttQuotaConfirm(
  audience: OttAudience,
  contentId: string,
  bytes: number,
): Promise<void> {
  const id = String(contentId || '').trim();
  const counted = Math.max(0, Math.floor(Number(bytes) || 0));
  if (!id || counted <= 0) return;

  const map = await readQueue();
  const key = queueItemKey(audience, id);
  const prev = map[key];
  map[key] = {
    audience,
    contentId: id,
    bytes: Math.max(prev?.bytes || 0, counted),
    attempts: prev?.attempts || 0,
    updatedAt: new Date().toISOString(),
  };
  await writeQueue(map);
}

/** Flush pending confirms so account quota matches downloads on any device. */
export async function flushOttQuotaConfirmQueue(): Promise<{
  synced: number;
  failed: number;
  quota: OttQuotaStatus | null;
}> {
  const map = await readQueue();
  const entries = Object.values(map);
  let synced = 0;
  let failed = 0;
  let latestQuota: OttQuotaStatus | null = null;

  for (const item of entries) {
    const key = queueItemKey(item.audience, item.contentId);
    try {
      const result = await confirmForAudience(item.audience, item.contentId, item.bytes);
      if (result.ok) {
        delete map[key];
        synced += 1;
        if (result.quota) latestQuota = result.quota;
      } else {
        map[key] = {
          ...item,
          attempts: (item.attempts || 0) + 1,
          updatedAt: new Date().toISOString(),
        };
        failed += 1;
      }
    } catch {
      map[key] = {
        ...item,
        attempts: (item.attempts || 0) + 1,
        updatedAt: new Date().toISOString(),
      };
      failed += 1;
    }
  }

  await writeQueue(map);
  return { synced, failed, quota: latestQuota };
}

/**
 * Confirm one download now (and keep a durable retry if offline / API fails).
 * Always call after a file is saved on device — including resume completions.
 */
export async function confirmOttDownloadForQuota(
  audience: OttAudience,
  contentId: string,
  bytes: number,
): Promise<{ ok: boolean; quota?: OttQuotaStatus | null }> {
  await enqueueOttQuotaConfirm(audience, contentId, bytes);
  const result = await confirmForAudience(audience, contentId, Math.max(0, Math.floor(bytes) || 0));
  if (result.ok) {
    const map = await readQueue();
    delete map[queueItemKey(audience, contentId)];
    await writeQueue(map);
  }
  return result;
}

/**
 * Backfill: any videos already on this device are confirmed against the logged-in account.
 * Fixes older downloads that finished locally but never hit /confirm.
 */
export async function syncOfflineFilesToAccountQuota(
  audience: OttAudience,
  scope: OttOfflineStorageScope,
): Promise<{ synced: number; failed: number; quota: OttQuotaStatus | null }> {
  const files = await listOfflineFiles(scope);
  for (const file of files) {
    if (!file?.contentId || !(file.bytes > 0)) continue;
    await enqueueOttQuotaConfirm(audience, file.contentId, file.bytes);
  }
  return flushOttQuotaConfirmQueue();
}
