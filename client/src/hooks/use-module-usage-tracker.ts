import { useEffect, useState } from "react";
import { useLocation, useSearch } from "wouter";
import {
  endModuleUsage,
  endModuleUsageOnUnload,
  getModuleUsageClientId,
  heartbeatModuleUsage,
  moduleUsageConfigFrom,
  randomId,
  startModuleUsage,
  type ModuleUsageConfig,
  type ModuleUsageEndReason,
} from "@/lib/module-usage-api";
import { registerModuleUsageTeardown } from "@/lib/module-usage-lifecycle";
import { ModuleUsageBus } from "@/lib/module-usage-tabs";
import {
  MODULE_USAGE_DEFAULTS,
  getModuleName,
  resolveModuleForPath,
} from "@/lib/module-registry";
import { isDesktopApp } from "@/lib/is-desktop-app";

export type ModuleUsageSnapshot = {
  moduleId: string | null;
  moduleName: string;
  /** Server-confirmed seconds for today plus locally active time since then. */
  projectedDailySeconds: number;
  /** Last authoritative total the server returned. */
  authoritativeDailySeconds: number;
  counting: boolean;
  /** True when another tab owns this module and this tab is standing by. */
  standby: boolean;
};

const ACTIVITY_EVENTS = [
  "pointerdown",
  "pointermove",
  "keydown",
  "touchstart",
  "wheel",
  "scroll",
] as const;

const ACTIVITY_THROTTLE_MS = 1000;
/** Give a re-claim attempt time to be useful without hammering the API. */
const STANDBY_RETRY_MS = 20_000;

function hasAuthToken(): boolean {
  try {
    return Boolean(localStorage.getItem("authToken"));
  } catch {
    return false;
  }
}

function nextLocalMidnightMs(): number {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5, 0);
  return next.getTime() - now.getTime();
}

/**
 * One in-memory controller for the whole app.
 *
 * Time is never invented on the client: elapsed display is a projection of the
 * last server total plus the locally active window, and every credited second
 * comes from a bounded server-side heartbeat interval.
 */
class ModuleUsageController {
  private bus = new ModuleUsageBus();

  private config: ModuleUsageConfig = { ...MODULE_USAGE_DEFAULTS };

  private clientId = "";

  private desiredModuleId: string | null = null;

  private session: { id: string; moduleId: string; idempotencyKey: string } | null = null;

  private seq = 0;

  private authoritativeSeconds = 0;

  private authoritativeAt = 0;

  private countingSince: number | null = null;

  private standbyModuleId: string | null = null;

  private lastActivityAt = Date.now();

  private lastActivityWriteAt = 0;

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  private midnightTimer: ReturnType<typeof setTimeout> | null = null;

  private standbyTimer: ReturnType<typeof setTimeout> | null = null;

  private abort: AbortController | null = null;

  /** Serializes start/end so a React double-effect cannot open two sessions. */
  private queue: Promise<unknown> = Promise.resolve();

  private listeners = new Set<(snapshot: ModuleUsageSnapshot) => void>();

  private attached = 0;

  private detachTimer: ReturnType<typeof setTimeout> | null = null;

  private domBound = false;

  private unsubscribeBus: (() => void) | null = null;

  private windowFocused = true;

  /** Native <video>/<audio> currently playing in this document. */
  private htmlMediaPlaying = false;

  /** Explicit hold from iframe/OTT players that do not bubble HTML5 events. */
  private playerHold = false;

  // ---------------------------------------------------------------- lifecycle

  attach(): void {
    if (this.detachTimer) {
      clearTimeout(this.detachTimer);
      this.detachTimer = null;
    }
    this.attached += 1;
    if (this.attached > 1 || this.domBound) return;
    this.clientId = getModuleUsageClientId();
    this.bindDom();
    this.scheduleMidnightRollover();
  }

  detach(): void {
    this.attached = Math.max(0, this.attached - 1);
    if (this.attached > 0) return;
    // React Strict Mode unmounts and immediately remounts; defer real teardown
    // so the in-flight session survives the double-invoke.
    if (this.detachTimer) clearTimeout(this.detachTimer);
    this.detachTimer = setTimeout(() => {
      this.detachTimer = null;
      if (this.attached > 0) return;
      this.unbindDom();
      void this.stop("navigation");
    }, 0);
  }

  private bindDom(): void {
    if (typeof window === "undefined" || this.domBound) return;
    this.domBound = true;
    this.windowFocused = typeof document === "undefined" || document.hasFocus?.() !== false;

    ACTIVITY_EVENTS.forEach((event) =>
      window.addEventListener(event, this.onActivity, { passive: true }),
    );
    document.addEventListener("play", this.onMediaPlay, true);
    document.addEventListener("playing", this.onMediaPlay, true);
    document.addEventListener("pause", this.onMediaPause, true);
    document.addEventListener("ended", this.onMediaPause, true);
    document.addEventListener("visibilitychange", this.onVisibilityChange);
    window.addEventListener("focus", this.onFocus);
    window.addEventListener("blur", this.onBlur);
    window.addEventListener("pagehide", this.onPageHide);
    window.addEventListener("beforeunload", this.onPageHide);

    this.unsubscribeBus?.();
    this.unsubscribeBus = this.bus.subscribe((message) => {
      if (message.type === "claim" && message.moduleId === this.session?.moduleId) {
        // Another tab took this module — stand down rather than double-count.
        void this.stop("superseded");
        this.standbyModuleId = message.moduleId;
        this.scheduleStandbyRetry();
      }
      if (message.type === "release" && message.moduleId === this.standbyModuleId) {
        this.standbyModuleId = null;
        void this.sync();
      }
      if (message.type === "stop") {
        void this.stop("logout");
      }
    });
  }

  private unbindDom(): void {
    if (typeof window === "undefined" || !this.domBound) return;
    this.domBound = false;
    this.unsubscribeBus?.();
    this.unsubscribeBus = null;
    ACTIVITY_EVENTS.forEach((event) => window.removeEventListener(event, this.onActivity));
    document.removeEventListener("play", this.onMediaPlay, true);
    document.removeEventListener("playing", this.onMediaPlay, true);
    document.removeEventListener("pause", this.onMediaPause, true);
    document.removeEventListener("ended", this.onMediaPause, true);
    document.removeEventListener("visibilitychange", this.onVisibilityChange);
    window.removeEventListener("focus", this.onFocus);
    window.removeEventListener("blur", this.onBlur);
    window.removeEventListener("pagehide", this.onPageHide);
    window.removeEventListener("beforeunload", this.onPageHide);
    this.clearTimers();
  }

  // ------------------------------------------------------------------- events

  /** Throttled: hundreds of pointer events collapse into one timestamp write. */
  private onActivity = (): void => {
    const now = Date.now();
    if (now - this.lastActivityWriteAt < ACTIVITY_THROTTLE_MS) return;
    this.lastActivityWriteAt = now;
    const wasIdle = this.isIdle(now);
    this.windowFocused = true;
    this.lastActivityAt = now;
    this.armIdleTimer();
    // Idle resume, or a first click after the window loaded unfocused (common
    // in the desktop EXE: Electron shows the window after JS has already run).
    if (wasIdle || !this.session) void this.sync();
  };

  /**
   * Video/audio playback is active use. Iframe players (Bunny, YouTube) never
   * bubble HTML5 events, so callers must also invoke `noteModuleUsagePlayback`.
   * HTML5 document pause must not clear that iframe hold.
   */
  setMediaPlaying(playing: boolean): void {
    const was = this.isMediaActive();
    this.playerHold = playing;
    this.lastActivityAt = Date.now();
    this.lastActivityWriteAt = this.lastActivityAt;
    this.windowFocused = true;
    this.armIdleTimer();
    if (this.isMediaActive() && (!was || !this.session)) void this.sync();
  }

  pingActivity(): void {
    this.onActivity();
  }

  private isMediaActive(): boolean {
    return this.htmlMediaPlaying || this.playerHold;
  }

  private onMediaPlay = (): void => {
    const was = this.isMediaActive();
    this.htmlMediaPlaying = true;
    this.lastActivityAt = Date.now();
    this.lastActivityWriteAt = this.lastActivityAt;
    this.windowFocused = true;
    this.armIdleTimer();
    if (!was || !this.session) void this.sync();
  };

  private onMediaPause = (): void => {
    this.htmlMediaPlaying = isHtmlMediaPlaying();
    this.lastActivityAt = Date.now();
    this.armIdleTimer();
  };

  private onVisibilityChange = (): void => {
    if (typeof document === "undefined") return;
    if (document.visibilityState === "hidden") {
      void this.stop("hidden");
    } else {
      this.lastActivityAt = Date.now();
      void this.sync();
    }
  };

  private onFocus = (): void => {
    this.windowFocused = true;
    this.lastActivityAt = Date.now();
    void this.sync();
  };

  private onBlur = (): void => {
    // Electron fires blur for DevTools, the title bar, and native menus while
    // the app is still on screen. Pause only when the document is actually hidden.
    if (isDesktopApp()) return;
    // Bunny/YouTube iframes steal window focus while the tab stays visible.
    if (this.isMediaActive() || isPlayerElementFocused()) return;
    this.windowFocused = false;
    void this.stop("hidden");
  };

  /**
   * Best effort only — a refresh or tab close that never delivers this still
   * settles correctly when the heartbeat lease expires server-side.
   */
  private onPageHide = (): void => {
    const session = this.session;
    if (!session) return;
    this.session = null;
    this.countingSince = null;
    this.stopHeartbeat();
    endModuleUsageOnUnload({
      sessionId: session.id,
      tabId: this.bus.tabId,
      endReason: "refresh",
    });
  };

  // -------------------------------------------------------------- public API

  setLocation(pathname: string): void {
    const nextModule = resolveModuleForPath(pathname);
    const nextId = nextModule?.id ?? null;
    if (nextId === this.desiredModuleId) return;
    this.desiredModuleId = nextId;
    this.standbyModuleId = null;
    this.lastActivityAt = Date.now();
    void this.sync("navigation");
  }

  subscribe(listener: (snapshot: ModuleUsageSnapshot) => void): () => void {
    this.listeners.add(listener);
    listener(this.snapshot());
    return () => this.listeners.delete(listener);
  }

  snapshot(): ModuleUsageSnapshot {
    const moduleId = this.session?.moduleId ?? this.desiredModuleId;
    const localSeconds = this.countingSince
      ? Math.max(0, Math.floor((Date.now() - this.countingSince) / 1000))
      : 0;
    return {
      moduleId,
      moduleName: moduleId ? getModuleName(moduleId) : "",
      authoritativeDailySeconds: this.authoritativeSeconds,
      projectedDailySeconds: this.authoritativeSeconds + localSeconds,
      counting: Boolean(this.session) && this.countingSince !== null,
      standby: Boolean(this.standbyModuleId),
    };
  }

  /** Called by every logout path through `stopModuleUsageTracking`. */
  teardown = (reason: ModuleUsageEndReason = "logout"): void => {
    this.bus.post({ type: "stop", reason, at: Date.now() });
    const session = this.session;
    this.desiredModuleId = null;
    this.standbyModuleId = null;
    if (!session) {
      this.resetCounters();
      return;
    }
    this.session = null;
    this.countingSince = null;
    this.stopHeartbeat();
    // Fire-and-forget with keepalive so it survives the redirect that follows.
    endModuleUsageOnUnload({ sessionId: session.id, tabId: this.bus.tabId, endReason: reason });
    this.resetCounters();
    this.notify();
  };

  // --------------------------------------------------------------- internals

  private isIdle(now = Date.now()): boolean {
    if (this.isMediaActive()) return false;
    return now - this.lastActivityAt >= this.config.idleThresholdSeconds * 1000;
  }

  /**
   * A session may accrue time only while every one of these holds. Anything
   * else means "the page is open", which is explicitly not countable.
   */
  private isCountable(): boolean {
    if (typeof document === "undefined") return false;
    if (!this.desiredModuleId) return false;
    if (!hasAuthToken()) return false;
    if (document.visibilityState !== "visible") return false;
    if (!isDesktopApp() && !this.windowFocused && !this.isMediaActive()) return false;
    if (this.isIdle()) return false;
    if (this.standbyModuleId === this.desiredModuleId) return false;
    return true;
  }

  /** All start/stop transitions funnel through one serialized queue. */
  private sync(reason: ModuleUsageEndReason = "navigation"): Promise<void> {
    this.queue = this.queue.then(() => this.syncNow(reason)).catch(() => undefined);
    return this.queue as Promise<void>;
  }

  private stop(reason: ModuleUsageEndReason): Promise<void> {
    this.queue = this.queue.then(() => this.endNow(reason)).catch(() => undefined);
    return this.queue as Promise<void>;
  }

  private async syncNow(reason: ModuleUsageEndReason): Promise<void> {
    const wanted = this.desiredModuleId;

    if (this.session && this.session.moduleId !== wanted) {
      await this.endNow(reason);
    }
    if (!this.isCountable()) {
      if (this.session) await this.endNow(reason);
      return;
    }
    if (this.session) {
      this.armIdleTimer();
      return;
    }
    if (!wanted) return;

    this.abort?.abort();
    this.abort = new AbortController();
    const idempotencyKey = randomId("mus");

    try {
      const data = await startModuleUsage(
        {
          moduleId: wanted,
          clientId: this.clientId || getModuleUsageClientId(),
          tabId: this.bus.tabId,
          idempotencyKey,
        },
        this.abort.signal,
      );

      this.config = moduleUsageConfigFrom(data);
      this.authoritativeSeconds = Math.max(0, Number(data.dailyActiveSeconds) || 0);
      this.authoritativeAt = Date.now();

      if (!data.owned) {
        // Another live tab owns this module — wait, do not create overlap.
        this.standbyModuleId = wanted;
        this.countingSince = null;
        this.scheduleStandbyRetry();
        this.notify();
        return;
      }

      this.session = { id: data.sessionId, moduleId: wanted, idempotencyKey };
      this.seq = 0;
      this.countingSince = Date.now();
      this.standbyModuleId = null;
      this.bus.post({ type: "claim", moduleId: wanted, tabId: this.bus.tabId, at: Date.now() });
      this.startHeartbeat();
      this.armIdleTimer();
      this.notify();
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        // Session superseded or expired — stop the clock immediately.
        this.teardown("timeout");
        return;
      }
      // Network blip: leave the module desired and let the next event retry.
      this.countingSince = null;
      this.notify();
    }
  }

  private async endNow(reason: ModuleUsageEndReason): Promise<void> {
    const session = this.session;
    this.stopHeartbeat();
    this.countingSince = null;
    if (!session) {
      this.notify();
      return;
    }
    this.session = null;
    this.bus.post({ type: "release", moduleId: session.moduleId, tabId: this.bus.tabId, at: Date.now() });

    try {
      const data = await endModuleUsage({
        sessionId: session.id,
        tabId: this.bus.tabId,
        endReason: reason,
      });
      this.authoritativeSeconds = Math.max(0, Number(data.dailyActiveSeconds) || 0);
      this.authoritativeAt = Date.now();
    } catch {
      // Un-acked end: the server lease expires the session and credits only up
      // to its last valid heartbeat, so nothing is over-counted.
    }
    this.notify();
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      void this.beat();
    }, Math.max(5, this.config.heartbeatSeconds) * 1000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) clearInterval(this.heartbeatTimer);
    this.heartbeatTimer = null;
  }

  private async beat(): Promise<void> {
    const session = this.session;
    if (!session) {
      this.stopHeartbeat();
      return;
    }
    if (!this.isCountable()) {
      await this.stop(this.isIdle() ? "idle" : "hidden");
      return;
    }

    this.seq += 1;
    try {
      const data = await heartbeatModuleUsage({
        sessionId: session.id,
        tabId: this.bus.tabId,
        seq: this.seq,
        active: true,
      });
      this.config = moduleUsageConfigFrom(data);
      this.authoritativeSeconds = Math.max(0, Number(data.dailyActiveSeconds) || 0);
      this.authoritativeAt = Date.now();
      // Reconcile the local projection against the server's own total.
      this.countingSince = Date.now();

      if (data.status !== "active" || data.accepted === false) {
        if (data.reason === "lease-expired" || data.status !== "active") {
          // Server closed it (lease timeout / logout elsewhere). Start clean.
          this.session = null;
          this.countingSince = null;
          this.stopHeartbeat();
          void this.sync("timeout");
        }
      }
      this.notify();
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        this.teardown("timeout");
        return;
      }
      if (status === 404) {
        this.session = null;
        this.countingSince = null;
        this.stopHeartbeat();
        void this.sync("timeout");
        return;
      }
      // Offline: keep the session and retry on the next tick. The server caps
      // each heartbeat, so the reconnect cannot credit the whole outage.
    }
  }

  private armIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    const dueInMs = this.config.idleThresholdSeconds * 1000 - (Date.now() - this.lastActivityAt);
    this.idleTimer = setTimeout(
      () => {
        if (this.isIdle()) void this.stop("idle");
      },
      Math.max(1000, dueInMs),
    );
  }

  private scheduleStandbyRetry(): void {
    if (this.standbyTimer) clearTimeout(this.standbyTimer);
    this.standbyTimer = setTimeout(() => {
      this.standbyTimer = null;
      if (!this.standbyModuleId) return;
      this.standbyModuleId = null;
      void this.sync();
    }, STANDBY_RETRY_MS);
  }

  /** Roll the session at local midnight so each day gets its own row. */
  private scheduleMidnightRollover(): void {
    if (this.midnightTimer) clearTimeout(this.midnightTimer);
    this.midnightTimer = setTimeout(() => {
      void this.stop("midnight").then(() => {
        this.scheduleMidnightRollover();
        void this.sync();
      });
    }, nextLocalMidnightMs());
  }

  private clearTimers(): void {
    this.stopHeartbeat();
    if (this.idleTimer) clearTimeout(this.idleTimer);
    if (this.midnightTimer) clearTimeout(this.midnightTimer);
    if (this.standbyTimer) clearTimeout(this.standbyTimer);
    this.idleTimer = null;
    this.midnightTimer = null;
    this.standbyTimer = null;
  }

  private resetCounters(): void {
    this.authoritativeSeconds = 0;
    this.authoritativeAt = 0;
    this.countingSince = null;
    this.seq = 0;
    this.clearTimers();
  }

  private notify(): void {
    const snapshot = this.snapshot();
    this.listeners.forEach((listener) => {
      try {
        listener(snapshot);
      } catch {
        /* ignore */
      }
    });
  }
}

let controller: ModuleUsageController | null = null;

function getController(): ModuleUsageController {
  if (!controller) controller = new ModuleUsageController();
  return controller;
}

function isHtmlMediaPlaying(): boolean {
  if (typeof document === "undefined") return false;
  const nodes = document.querySelectorAll("video, audio");
  for (const node of nodes) {
    if (
      node instanceof HTMLMediaElement &&
      !node.paused &&
      !node.ended &&
      node.readyState > 1
    ) {
      return true;
    }
  }
  return false;
}

function isPlayerElementFocused(): boolean {
  if (typeof document === "undefined") return false;
  const el = document.activeElement;
  if (!el) return false;
  const tag = el.tagName;
  return tag === "IFRAME" || tag === "VIDEO" || tag === "AUDIO";
}

/** Keep the current module session alive for the duration of media playback. */
export function noteModuleUsagePlayback(playing: boolean): void {
  getController().setMediaPlaying(playing);
}

/** Throttled pointer-equivalent ping; used by players that only emit timeupdate. */
export function noteModuleUsageActivity(): void {
  getController().pingActivity();
}

/**
 * YouTube/Bunny iframes never bubble HTML5 play events. Call while a dedicated
 * iframe player is open so hands-off watching is still counted on web/desktop.
 */
export function useModuleUsageIframePlayback(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    noteModuleUsagePlayback(true);
    return () => noteModuleUsagePlayback(false);
  }, [active]);
}

/**
 * Mount once, near the router. Route changes are observed centrally, so module
 * pages never need to know that tracking exists.
 */
export function useModuleUsageTracker(): void {
  const [location] = useLocation();
  const search = useSearch();

  useEffect(() => {
    const instance = getController();
    instance.attach();
    const unregister = registerModuleUsageTeardown(instance.teardown);
    return () => {
      unregister();
      instance.detach();
    };
  }, []);

  useEffect(() => {
    const qs = search ? (search.startsWith("?") ? search : `?${search}`) : "";
    getController().setLocation(`${location}${qs}`);
  }, [location, search]);
}

/** Live elapsed display: last server total + locally active time. */
export function useModuleUsageSnapshot(refreshMs = 1000): ModuleUsageSnapshot {
  const [snapshot, setSnapshot] = useState<ModuleUsageSnapshot>(() => getController().snapshot());

  useEffect(() => {
    const instance = getController();
    const unsubscribe = instance.subscribe(setSnapshot);
    const id = setInterval(() => setSnapshot(instance.snapshot()), Math.max(250, refreshMs));
    return () => {
      unsubscribe();
      clearInterval(id);
    };
  }, [refreshMs]);

  return snapshot;
}
