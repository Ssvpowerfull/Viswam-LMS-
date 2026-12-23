import { API_BASE_URL } from "@/lib/api-config";

export type CloudCastDevice = { deviceId: string; deviceName: string };

function authToken(): string {
  return localStorage.getItem("authToken") || "";
}

export function relayHttpBase(): string {
  if (API_BASE_URL) return API_BASE_URL.replace(/\/$/, "");
  if (typeof window !== "undefined") return window.location.origin;
  return "";
}

export function relaySocketUrl(): string {
  return relayHttpBase().replace(/^http/, "ws") + "/api/ott/relay";
}

export async function requestRelayTicket(): Promise<string | null> {
  try {
    const res = await fetch(`${relayHttpBase()}/api/ott/relay/ticket`, {
      method: "POST",
      headers: { Authorization: `Bearer ${authToken()}`, "Content-Type": "application/json" },
    });
    const json = await res.json().catch(() => ({}));
    return res.ok && typeof json?.data?.ticket === "string" ? json.data.ticket : null;
  } catch {
    return null;
  }
}

export function tvDeviceId(): string {
  const key = "skillhourTvDeviceId";
  const existing = localStorage.getItem(key);
  if (existing) return existing;
  const next = crypto.randomUUID();
  localStorage.setItem(key, next);
  return next;
}

type RelayMessage = Record<string, unknown>;

export function connectRelay(role: "tv" | "sender", deviceId: string, deviceName: string) {
  let socket: WebSocket | null = null;
  let seq = 0;
  let closed = false;
  let attempt = 0;
  const listeners = new Set<(message: RelayMessage) => void>();

  const open = async () => {
    if (closed) return;
    const ticket = await requestRelayTicket();
    if (!ticket || closed) return;
    socket = new WebSocket(relaySocketUrl());
    socket.addEventListener("open", () => {
      attempt = 0;
      socket?.send(JSON.stringify({ ticket, role, deviceId, deviceName }));
    });
    socket.addEventListener("message", (event) => {
      try {
        const message = JSON.parse(String(event.data)) as RelayMessage;
        for (const listener of listeners) listener(message);
      } catch {
        /* ignore malformed relay frames */
      }
    });
    socket.addEventListener("close", () => {
      if (closed || attempt >= 5) return;
      const wait = Math.min(8000, 500 * 2 ** attempt);
      attempt += 1;
      window.setTimeout(() => void open(), wait);
    });
  };

  void open();
  return {
    send(message: RelayMessage) {
      if (!socket || socket.readyState !== WebSocket.OPEN) return false;
      seq += 1;
      socket.send(JSON.stringify({ ...message, seq }));
      return true;
    },
    onMessage(listener: (message: RelayMessage) => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    close() {
      closed = true;
      socket?.close();
    },
  };
}

export async function listRegisteredCastDevices(timeoutMs = 2500): Promise<CloudCastDevice[]> {
  const relay = connectRelay("sender", `sender-${crypto.randomUUID()}`, "SkillHour");
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      relay.close();
      resolve([]);
    }, timeoutMs);
    relay.onMessage((message) => {
      if (message.type !== "DEVICES" || !Array.isArray(message.devices)) return;
      window.clearTimeout(timer);
      relay.close();
      resolve(
        (message.devices as CloudCastDevice[]).filter((device) => device?.deviceId && device?.deviceName),
      );
    });
  });
}
