import { getToken } from '@/src/lib/api';
import type { OttOfflineScope, OttOfflineStorageScope } from '@/src/lib/ott-offline';

/** Stable account id from login or /api/auth/me (handles id vs _id / userId and BSON-style objects). */
export function normalizeOttAccountId(
  user?: { id?: unknown; _id?: unknown; userId?: unknown } | null,
): string {
  for (const key of ['id', '_id', 'userId'] as const) {
    const raw = user?.[key];
    if (raw == null) continue;
    if (typeof raw === 'object') {
      const oid = (raw as { $oid?: unknown }).$oid;
      if (oid != null) {
        const s = String(oid).trim();
        if (s) return s;
      }
      const asString = String(raw).trim();
      if (asString && asString !== '[object Object]' && /^[a-f0-9]{24}$/i.test(asString)) {
        return asString;
      }
      continue;
    }
    const s = String(raw).trim();
    if (s && s !== '[object Object]') return s;
  }
  return '';
}

/** Read userId / id from the JWT payload (no signature verify). */
type NodeBuffer = { from: (s: string, enc: string) => { toString: (enc: string) => string } };

/** Buffer exists under Node/Jest only; React Native has atob. */
function nodeBuffer(): NodeBuffer | undefined {
  return (globalThis as unknown as { Buffer?: NodeBuffer }).Buffer;
}

export function getUserIdFromAuthTokenSync(token?: string | null): string {
  const raw = String(token || '').trim();
  if (!raw || !raw.includes('.')) return '';
  try {
    const payloadPart = raw.split('.')[1];
    if (!payloadPart) return '';
    const padded = payloadPart.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const b64 = padded + '='.repeat(padLen);
    let json = '';
    if (typeof atob === 'function') {
      json = atob(b64);
    } else if (typeof nodeBuffer()?.from === 'function') {
      json = nodeBuffer()!.from(b64, 'base64').toString('utf8');
    } else {
      return '';
    }
    const payload = JSON.parse(json) as { userId?: string; id?: string; sub?: string };
    return String(payload.userId || payload.id || payload.sub || '').trim();
  } catch {
    return '';
  }
}

export async function resolveOttAccountIdAsync(
  user?: { id?: unknown; _id?: unknown; userId?: unknown } | null,
): Promise<string> {
  const fromUser = normalizeOttAccountId(user);
  if (fromUser) return fromUser;
  const token = await getToken();
  return getUserIdFromAuthTokenSync(token);
}

/** Per-account offline storage - teachers on the same device do not share downloads. */
export function resolveOttOfflineScope(
  role: OttOfflineScope,
  userId?: string | null,
): OttOfflineStorageScope {
  const id = String(userId || '').trim();
  if (id) return `${role}:${id}` as OttOfflineStorageScope;
  return role;
}
