import { API_BASE_URL, getToken } from '@/src/lib/api';

export type CloudCastDevice = { deviceId: string; deviceName: string };

function relaySocketUrl() {
  return API_BASE_URL.replace(/\/$/, '').replace(/^http/, 'ws') + '/api/ott/relay';
}

async function requestRelayTicket(): Promise<string | null> {
  const token = await getToken();
  if (!token) return null;
  try {
    const res = await fetch(`${API_BASE_URL.replace(/\/$/, '')}/api/ott/relay/ticket`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    });
    const json = await res.json().catch(() => ({}));
    return res.ok && typeof json?.data?.ticket === 'string' ? json.data.ticket : null;
  } catch {
    return null;
  }
}

export function connectRelay(role: 'tv' | 'sender', deviceId: string, deviceName: string) {
  let socket: WebSocket | null = null;
  let seq = 0;
  let closed = false;
  let attempt = 0;
  const listeners = new Set<(message: Record<string, unknown>) => void>();

  const open = async () => {
    if (closed) return;
    const ticket = await requestRelayTicket();
    if (!ticket || closed) return;
    socket = new WebSocket(relaySocketUrl());
    socket.onopen = () => {
      attempt = 0;
      socket?.send(JSON.stringify({ ticket, role, deviceId, deviceName }));
    };
    socket.onmessage = (event) => {
      try {
        const message = JSON.parse(String(event.data)) as Record<string, unknown>;
        for (const listener of listeners) listener(message);
      } catch {
        /* ignore */
      }
    };
    socket.onclose = () => {
      if (closed || attempt >= 5) return;
      const wait = Math.min(8000, 500 * 2 ** attempt);
      attempt += 1;
      setTimeout(() => void open(), wait);
    };
  };

  void open();
  return {
    send(message: Record<string, unknown>) {
      if (!socket || socket.readyState !== WebSocket.OPEN) return false;
      seq += 1;
      socket.send(JSON.stringify({ ...message, seq }));
      return true;
    },
    onMessage(listener: (message: Record<string, unknown>) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      closed = true;
      socket?.close();
    },
  };
}

export async function listRegisteredCastDevices(timeoutMs = 2500): Promise<CloudCastDevice[]> {
  const relay = connectRelay('sender', `sender-${Date.now()}`, 'SkillHour');
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      relay.close();
      resolve([]);
    }, timeoutMs);
    relay.onMessage((message) => {
      if (message.type !== 'DEVICES' || !Array.isArray(message.devices)) return;
      clearTimeout(timer);
      relay.close();
      resolve(
        (message.devices as CloudCastDevice[]).filter((device) => device?.deviceId && device?.deviceName),
      );
    });
  });
}
