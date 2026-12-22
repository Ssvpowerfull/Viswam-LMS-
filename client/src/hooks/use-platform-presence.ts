import { useEffect, useRef } from 'react';
import { API_BASE_URL } from '@/lib/api-config';
import { getAuthToken as getToken } from '@/lib/auth-utils';
import { sendPresenceHeartbeat, type PresenceActivity } from '@/lib/platform-presence';

const INTERVAL_MS = 30_000;

/**
 * Authenticated presence heartbeat (30s). Tabs share one session id.
 */
export function usePlatformPresence(activityType: PresenceActivity = 'browsing', enabled = true) {
  const activityRef = useRef(activityType);
  activityRef.current = activityType;

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const tick = async () => {
      const token = getToken?.() || localStorage.getItem('token') || localStorage.getItem('authToken');
      if (!token || cancelled) return;
      try {
        await sendPresenceHeartbeat({
          apiBase: API_BASE_URL.replace(/\/$/, ''),
          token,
          activityType: activityRef.current,
        });
      } catch {
        /* swallow — presence is best-effort */
      }
    };

    tick();
    const id = window.setInterval(tick, INTERVAL_MS);
    const onVis = () => {
      if (document.visibilityState === 'visible') tick();
    };
    document.addEventListener('visibilitychange', onVis);
    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [enabled]);
}
