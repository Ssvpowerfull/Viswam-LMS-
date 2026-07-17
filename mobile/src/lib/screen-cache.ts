import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'viswam:screen-cache:';

/** Active account — disk entries from other users are ignored / overwritten. */
let cacheOwnerId: string | null = null;

type OwnedEnvelope<T> = { ownerId: string; data: T };

export function setScreenCacheOwner(userId: string | null | undefined): void {
  cacheOwnerId = userId ? String(userId) : null;
}

export function getScreenCacheOwner(): string | null {
  return cacheOwnerId;
}

function isOwnedEnvelope(value: unknown): value is OwnedEnvelope<unknown> {
  return Boolean(
    value &&
      typeof value === 'object' &&
      'ownerId' in value &&
      'data' in value &&
      typeof (value as OwnedEnvelope<unknown>).ownerId === 'string',
  );
}

export async function readScreenCache<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (isOwnedEnvelope(parsed)) {
      if (cacheOwnerId && parsed.ownerId !== cacheOwnerId) return null;
      return parsed.data as T;
    }
    // Legacy unscoped entries — only reuse when no owner is set yet.
    if (cacheOwnerId) return null;
    return parsed as T;
  } catch {
    return null;
  }
}

export async function writeScreenCache<T>(key: string, value: T): Promise<void> {
  try {
    const payload: OwnedEnvelope<T> | T = cacheOwnerId
      ? { ownerId: cacheOwnerId, data: value }
      : value;
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(payload));
  } catch {
    // ignore quota / serialization errors
  }
}

export async function clearScreenCache(key: string): Promise<void> {
  await AsyncStorage.removeItem(PREFIX + key).catch(() => {});
}
