import AsyncStorage from '@react-native-async-storage/async-storage';

const PREFIX = 'viswam:screen-cache:';

export async function readScreenCache<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export async function writeScreenCache<T>(key: string, value: T): Promise<void> {
  try {
    await AsyncStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // ignore quota / serialization errors
  }
}

export async function clearScreenCache(key: string): Promise<void> {
  await AsyncStorage.removeItem(PREFIX + key).catch(() => {});
}
