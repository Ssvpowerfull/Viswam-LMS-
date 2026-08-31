import { randomId } from "@/lib/module-usage-api";

/**
 * Cross-tab ownership for module usage tracking.
 *
 * One tab per (user, module, browser) is the *owner* and the only one allowed
 * to send billable heartbeats. This is a courtesy layer that avoids pointless
 * request churn — the real guarantee is on the server, where a partial unique
 * index allows a single `active` session per user + module and the heartbeat
 * lease reclaims ownership from tabs that vanish.
 *
 * Uses `BroadcastChannel` when available and falls back to `storage` events,
 * which fire in every other tab of the same origin.
 */
const CHANNEL_NAME = "viswam-module-usage";
const FALLBACK_KEY = "viswamModuleUsageBus";

export type ModuleUsageBusMessage =
  | { type: "claim"; moduleId: string; tabId: string; at: number }
  | { type: "release"; moduleId: string; tabId: string; at: number }
  | { type: "stop"; reason: string; at: number };

type Listener = (message: ModuleUsageBusMessage) => void;

export class ModuleUsageBus {
  readonly tabId: string;

  private channel: BroadcastChannel | null = null;

  private listeners = new Set<Listener>();

  private onStorage: ((event: StorageEvent) => void) | null = null;

  constructor(tabId?: string) {
    this.tabId = tabId || randomId("tab");
    if (typeof window === "undefined") return;

    try {
      if (typeof BroadcastChannel !== "undefined") {
        this.channel = new BroadcastChannel(CHANNEL_NAME);
        this.channel.onmessage = (event) => this.emit(event.data as ModuleUsageBusMessage);
      }
    } catch {
      this.channel = null;
    }

    if (!this.channel) {
      this.onStorage = (event: StorageEvent) => {
        if (event.key !== FALLBACK_KEY || !event.newValue) return;
        try {
          this.emit(JSON.parse(event.newValue) as ModuleUsageBusMessage);
        } catch {
          /* ignore malformed payloads */
        }
      };
      window.addEventListener("storage", this.onStorage);
    }
  }

  private emit(message: ModuleUsageBusMessage) {
    if (!message || typeof message !== "object") return;
    // Never react to our own broadcast.
    if ("tabId" in message && message.tabId === this.tabId) return;
    this.listeners.forEach((listener) => {
      try {
        listener(message);
      } catch {
        /* one bad listener must not break the others */
      }
    });
  }

  post(message: ModuleUsageBusMessage): void {
    if (typeof window === "undefined") return;
    try {
      if (this.channel) {
        this.channel.postMessage(message);
        return;
      }
      // `storage` only fires on a value change — stamp it to force one.
      localStorage.setItem(FALLBACK_KEY, JSON.stringify(message));
    } catch {
      /* private mode / quota — ownership still resolves server-side */
    }
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  close(): void {
    this.listeners.clear();
    try {
      this.channel?.close();
    } catch {
      /* ignore */
    }
    this.channel = null;
    if (this.onStorage && typeof window !== "undefined") {
      window.removeEventListener("storage", this.onStorage);
      this.onStorage = null;
    }
  }
}
