/**
 * Stable device session id for presence/playback (not per browser tab).
 * Stored in localStorage so multiple tabs share one session.
 */
const STORAGE_KEY = 'viswam_platform_session_id';

function randomId() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) return crypto.randomUUID();
  return `s_${Date.now()}_${Math.random().toString(36).slice(2, 12)}`;
}

export function getPlatformSessionId(): string {
  try {
    let id = localStorage.getItem(STORAGE_KEY);
    if (!id) {
      id = randomId();
      localStorage.setItem(STORAGE_KEY, id);
    }
    return id;
  } catch {
    return randomId();
  }
}

export function detectClientType(): 'web' | 'mobile' | 'tv' | 'desktop' {
  try {
    if (typeof window !== 'undefined' && (window as unknown as { __VISWAM_DESKTOP__?: boolean }).__VISWAM_DESKTOP__) {
      return 'desktop';
    }
    const ua = navigator.userAgent || '';
    if (/Android.*TV|SMART-TV|AFT|AppleTV|CrKey|TV/i.test(ua)) return 'tv';
    if (/Mobile|Android|iPhone|iPad/i.test(ua)) return 'mobile';
  } catch {
    /* ignore */
  }
  return 'web';
}

export type PresenceActivity = 'browsing' | 'examination' | 'download' | 'playback' | 'other';

export async function sendPresenceHeartbeat(opts: {
  apiBase: string;
  token: string;
  activityType?: PresenceActivity;
  clientType?: string;
}): Promise<void> {
  const { apiBase, token, activityType = 'browsing', clientType } = opts;
  await fetch(`${apiBase}/api/presence/heartbeat`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sessionId: getPlatformSessionId(),
      clientType: clientType || detectClientType(),
      activityType,
    }),
  });
}

export async function sendPlaybackHeartbeat(opts: {
  apiBase: string;
  token: string;
  contentId?: string;
  status: 'playing' | 'paused' | 'stopped';
  positionSeconds?: number;
  clientType?: string;
}): Promise<void> {
  const { apiBase, token, contentId, status, positionSeconds = 0, clientType } = opts;
  await fetch(`${apiBase}/api/playback/heartbeat`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      sessionId: getPlatformSessionId(),
      contentId: contentId || null,
      status,
      positionSeconds,
      clientType: clientType || detectClientType(),
    }),
  });
}
