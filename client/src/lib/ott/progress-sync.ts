import { apiFetch } from '@/lib/api-config';
import { WatchProgressOutbox, type QueuedWatch } from './progress-outbox';

const STORAGE_KEY = 'ott-watch-outbox-v1';
/** 4xx answers that describe the payload (not the session or the network) will never change on retry. */
export function isPermanentRejection(status: number): boolean {
  return status === 400 || status === 404 || status === 413 || status === 422;
}
export function ottProgressOwner(): string | null {
  try { const user = JSON.parse(localStorage.getItem('user') || 'null'); return user?._id || user?.id || null; }
  catch { return null; }
}
export const ottProgressOutbox = new WatchProgressOutbox({
  read: async () => {
    try { const rows = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'); return Array.isArray(rows) ? rows : []; }
    catch { return []; }
  },
  write: async (entries) => { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); },
  owner: async () => ottProgressOwner(),
  send: async (entry: QueuedWatch) => {
    const token = localStorage.getItem('authToken');
    if (!token || ottProgressOwner() !== entry.owner) return false;
    try {
      const response = await apiFetch(`/api/${entry.audience}/ott/progress`, {
        method: 'POST', keepalive: true, headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(entry.payload),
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
  const flush = () => { void ottProgressOutbox.flush().catch(() => {}); };
  const timer = window.setInterval(flush, 30000);
  window.addEventListener('online', flush);
  flush();
  return () => { window.clearInterval(timer); window.removeEventListener('online', flush); };
}
