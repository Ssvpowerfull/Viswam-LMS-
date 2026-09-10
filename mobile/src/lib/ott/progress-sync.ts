import AsyncStorage from '@react-native-async-storage/async-storage';
import { AppState } from 'react-native';
import { apiFetch, getStoredUser, getToken } from '@/src/lib/api';
import { WatchProgressOutbox } from './progress-outbox';

const STORAGE_KEY = 'ott-watch-outbox-v1';
/** 4xx answers that describe the payload (not the session or the network) will never change on retry. */
export function isPermanentRejection(status: number): boolean {
  return status === 400 || status === 404 || status === 413 || status === 422;
}
export async function ottProgressOwner(): Promise<string | null> {
  const user = await getStoredUser();
  return user?._id || user?.id || null;
}
export const ottProgressOutbox = new WatchProgressOutbox({
  read: async () => {
    try { const rows = JSON.parse(await AsyncStorage.getItem(STORAGE_KEY) || '[]'); return Array.isArray(rows) ? rows : []; }
    catch { return []; }
  },
  write: async (entries) => { await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); },
  owner: ottProgressOwner,
  send: async (entry) => {
    const token = await getToken();
    if (!token || await ottProgressOwner() !== entry.owner) return false;
    try {
      const response = await apiFetch(`/api/${entry.audience}/ott/progress`, {
        method: 'POST', headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(entry.payload),
      });
      if (response.ok) return true;
      // The server judged this snapshot itself invalid: retrying can never succeed, so drop it.
      if (isPermanentRejection(response.status)) {
        console.warn(`OTT watch snapshot rejected (${response.status}); discarding`, entry.payload.contentId);
        return true;
      }
      return false;
    } catch { return false; }
  },
});

export function startOttProgressSync() {
  const flush = () => { if (AppState.currentState === 'active') void ottProgressOutbox.flush().catch(() => {}); };
  const timer = setInterval(flush, 30000);
  const listener = AppState.addEventListener('change', (state) => { if (state === 'active') flush(); });
  flush();
  return () => { clearInterval(timer); listener.remove(); };
}
