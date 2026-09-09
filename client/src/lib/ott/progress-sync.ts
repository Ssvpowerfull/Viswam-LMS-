import { apiFetch } from '@/lib/api-config';
import { WatchProgressOutbox, type QueuedWatch } from './progress-outbox';

const STORAGE_KEY = 'ott-watch-outbox-v1';
export function ottProgressOwner(): string | null {
  try { const user = JSON.parse(localStorage.getItem('user') || 'null'); return user?._id || user?.id || null; }
  catch { return null; }
}
export const ottProgressOutbox = new WatchProgressOutbox({
  read: async () => JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'),
  write: async (entries) => { localStorage.setItem(STORAGE_KEY, JSON.stringify(entries)); },
  owner: async () => ottProgressOwner(),
  send: async (entry: QueuedWatch) => {
    const token = localStorage.getItem('authToken');
    if (!token || ottProgressOwner() !== entry.owner) return false;
    try {
      const response = await apiFetch(`/api/${entry.audience}/ott/progress`, {
        method: 'POST', keepalive: true, headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(entry.payload),
      });
      return response.ok;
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
