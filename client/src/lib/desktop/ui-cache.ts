/**
 * Tiny localStorage-backed cache for desktop (exe) screens so repeat visits
 * to Home / My Classes render instantly from the last payload while a fresh
 * copy is fetched in the background.
 */

const PREFIX = "viswam:exe-cache:";

export function readUiCache<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export function writeUiCache<T>(key: string, value: T): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // ignore quota / serialization errors
  }
}
