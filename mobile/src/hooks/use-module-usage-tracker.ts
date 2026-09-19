import { useEffect } from 'react';
import { AppState, DeviceEventEmitter, Keyboard, type AppStateStatus } from 'react-native';
import { usePathname } from 'expo-router';
import {
  endModuleUsage,
  getModuleUsageClientId,
  heartbeatModuleUsage,
  moduleUsageConfigFrom,
  randomId,
  startModuleUsage,
  type ModuleUsageConfig,
  type ModuleUsageEndReason,
} from '@/src/lib/module-usage-api';
import { registerModuleUsageTeardown } from '@/src/lib/module-usage-lifecycle';
import { MODULE_USAGE_DEFAULTS, resolveModuleForPath } from '@/src/lib/module-registry';
import { useAuth } from '@/src/lib/auth';

const STANDBY_RETRY_MS = 20_000;
const ACTIVITY_THROTTLE_MS = 1000;
const ANDROID_TV_REMOTE_EVENT = 'AndroidTvRemoteKey';

function nextLocalMidnightMs(): number {
  const now = new Date();
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 5, 0);
  return next.getTime() - now.getTime();
}

/**
 * One in-memory controller for the native app.
 *
 * Same protocol as the web tracker: start / heartbeat / end against
 * `/api/module-usage`. Time is credited only on the server.
 */
class ModuleUsageController {
  private config: ModuleUsageConfig = { ...MODULE_USAGE_DEFAULTS };

  private clientId = '';

  private tabId = randomId('tab');

  private desiredModuleId: string | null = null;

  private session: { id: string; moduleId: string; idempotencyKey: string } | null = null;

  private seq = 0;

  private standbyModuleId: string | null = null;

  private lastActivityAt = Date.now();

  private lastActivityWriteAt = 0;

  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;

  private idleTimer: ReturnType<typeof setTimeout> | null = null;

  private midnightTimer: ReturnType<typeof setTimeout> | null = null;

  private standbyTimer: ReturnType<typeof setTimeout> | null = null;

  private abort: AbortController | null = null;

  private queue: Promise<unknown> = Promise.resolve();

  private attached = 0;

  private detachTimer: ReturnType<typeof setTimeout> | null = null;

  private bound = false;

  private appActive = true;

  private authenticated = false;

  /** True while a video/audio player reports it is actually playing. */
  private mediaPlaying = false;

  private unsubscribers: Array<() => void> = [];

  attach(): void {
    if (this.detachTimer) {
      clearTimeout(this.detachTimer);
      this.detachTimer = null;
    }
    this.attached += 1;
    if (this.attached > 1 || this.bound) return;
    this.bind();
    this.scheduleMidnightRollover();
    void getModuleUsageClientId().then((id) => {
      this.clientId = id;
      void this.sync();
    });
  }

  detach(): void {
    this.attached = Math.max(0, this.attached - 1);
    if (this.attached > 0) return;
    if (this.detachTimer) clearTimeout(this.detachTimer);
    this.detachTimer = setTimeout(() => {
      this.detachTimer = null;
      if (this.attached > 0) return;
      this.unbind();
      void this.stop('navigation');
    }, 0);
  }

  private bind(): void {
    if (this.bound) return;
    this.bound = true;
    this.appActive = AppState.currentState === 'active';

    const appSub = AppState.addEventListener('change', this.onAppState);
    const keyboardShow = Keyboard.addListener('keyboardDidShow', this.onActivity);
    const keyboardHide = Keyboard.addListener('keyboardDidHide', this.onActivity);
    const tvSub = DeviceEventEmitter.addListener(ANDROID_TV_REMOTE_EVENT, this.onActivity);

    this.unsubscribers = [
      () => appSub.remove(),
      () => keyboardShow.remove(),
      () => keyboardHide.remove(),
      () => tvSub.remove(),
    ];
  }

  private unbind(): void {
    if (!this.bound) return;
    this.bound = false;
    this.unsubscribers.forEach((fn) => {
      try {
        fn();
      } catch {
        /* ignore */
      }
    });
    this.unsubscribers = [];
    this.clearTimers();
  }

  onActivity = (): void => {
    const now = Date.now();
    if (now - this.lastActivityWriteAt < ACTIVITY_THROTTLE_MS) return;
    this.lastActivityWriteAt = now;
    const wasIdle = this.isIdle(now);
    this.lastActivityAt = now;
    this.armIdleTimer();
    if (wasIdle || !this.session) void this.sync();
  };

  /**
   * Video/audio playback is active use. Without this, a hands-off watch is
   * cut after the idle threshold (~2 min) and credited as a short session.
   */
  setMediaPlaying(playing: boolean): void {
    const wasPlaying = this.mediaPlaying;
    this.mediaPlaying = playing;
    this.lastActivityAt = Date.now();
    this.lastActivityWriteAt = this.lastActivityAt;
    this.armIdleTimer();
    if (playing && (!wasPlaying || !this.session)) void this.sync();
  }

  private onAppState = (state: AppStateStatus): void => {
    if (state === 'active') {
      this.appActive = true;
      this.lastActivityAt = Date.now();
      void this.sync();
      return;
    }
    // iOS fires `inactive` during landscape video, fullscreen, and Control
    // Center. That is still foreground usage — only leave when backgrounded.
    if (state !== 'background') return;
    this.appActive = false;
    void this.stop('hidden');
  };

  setAuthenticated(value: boolean): void {
    if (this.authenticated === value) return;
    this.authenticated = value;
    if (!value) {
      this.desiredModuleId = null;
      this.standbyModuleId = null;
      void this.stop('logout');
      return;
    }
    this.lastActivityAt = Date.now();
    void this.sync();
  }

  setLocation(pathname: string): void {
    const nextModule = resolveModuleForPath(pathname);
    const nextId = nextModule?.id ?? null;
    if (nextId === this.desiredModuleId) return;
    this.desiredModuleId = nextId;
    this.standbyModuleId = null;
    this.lastActivityAt = Date.now();
    void this.sync('navigation');
  }

  teardown = (reason: ModuleUsageEndReason = 'logout'): Promise<void> => {
    this.desiredModuleId = null;
    this.standbyModuleId = null;
    return this.stop(reason);
  };

  private isIdle(now = Date.now()): boolean {
    if (this.mediaPlaying) return false;
    return now - this.lastActivityAt >= this.config.idleThresholdSeconds * 1000;
  }

  private isCountable(): boolean {
    if (!this.desiredModuleId) return false;
    if (!this.authenticated) return false;
    if (!this.appActive) return false;
    if (this.isIdle()) return false;
    if (this.standbyModuleId === this.desiredModuleId) return false;
    return true;
  }

  private sync(reason: ModuleUsageEndReason = 'navigation'): Promise<void> {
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
    if (!wanted || !this.clientId) return;

    this.abort?.abort();
    this.abort = new AbortController();
    const idempotencyKey = randomId('mus');

    try {
      const data = await startModuleUsage(
        {
          moduleId: wanted,
          clientId: this.clientId,
          tabId: this.tabId,
          idempotencyKey,
        },
        this.abort.signal,
      );

      this.config = moduleUsageConfigFrom(data);

      if (!data.owned) {
        this.standbyModuleId = wanted;
        this.scheduleStandbyRetry();
        return;
      }

      this.session = { id: data.sessionId, moduleId: wanted, idempotencyKey };
      this.seq = 0;
      this.standbyModuleId = null;
      this.startHeartbeat();
      this.armIdleTimer();
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        this.teardown('timeout');
      }
    }
  }

  private async endNow(reason: ModuleUsageEndReason): Promise<void> {
    const session = this.session;
    this.stopHeartbeat();
    if (!session) return;
    this.session = null;

    try {
      await endModuleUsage({
        sessionId: session.id,
        tabId: this.tabId,
        endReason: reason,
      });
    } catch {
      /* lease expiry is the safety net */
    }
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
      await this.stop(this.isIdle() ? 'idle' : 'hidden');
      return;
    }

    this.seq += 1;
    try {
      const data = await heartbeatModuleUsage({
        sessionId: session.id,
        tabId: this.tabId,
        seq: this.seq,
        active: true,
      });
      this.config = moduleUsageConfigFrom(data);

      if (data.status !== 'active' || data.accepted === false) {
        if (data.reason === 'lease-expired' || data.status !== 'active') {
          this.session = null;
          this.stopHeartbeat();
          void this.sync('timeout');
        }
      }
    } catch (err) {
      const status = (err as { status?: number })?.status;
      if (status === 401) {
        this.teardown('timeout');
        return;
      }
      if (status === 404) {
        this.session = null;
        this.stopHeartbeat();
        void this.sync('timeout');
      }
    }
  }

  private armIdleTimer(): void {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    const dueInMs = this.config.idleThresholdSeconds * 1000 - (Date.now() - this.lastActivityAt);
    this.idleTimer = setTimeout(
      () => {
        if (this.isIdle()) void this.stop('idle');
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

  private scheduleMidnightRollover(): void {
    if (this.midnightTimer) clearTimeout(this.midnightTimer);
    this.midnightTimer = setTimeout(() => {
      void this.stop('midnight').then(() => {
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

}

let controller: ModuleUsageController | null = null;

function getController(): ModuleUsageController {
  if (!controller) controller = new ModuleUsageController();
  return controller;
}

export function noteModuleUsageActivity(): void {
  getController().onActivity();
}

/** Keep the current module session alive for the duration of media playback. */
export function noteModuleUsagePlayback(playing: boolean): void {
  getController().setMediaPlaying(playing);
}

/**
 * Mount once near the native router. Route changes are observed centrally.
 */
export function useModuleUsageTracker(): void {
  const pathname = usePathname();
  const { user, loading } = useAuth();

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
    getController().setAuthenticated(Boolean(user) && !loading);
  }, [user, loading]);

  useEffect(() => {
    getController().setLocation(pathname || '');
  }, [pathname]);
}
