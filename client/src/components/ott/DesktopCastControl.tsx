import { useCallback, useEffect, useRef, useState } from "react";
import { Cast, Loader2, Pause, Play, Square, Volume2, X } from "lucide-react";
import {
  CAST_HANDOFF_REWIND_S,
  desktopCastErrorText,
  getDesktopCastBridge,
  pickDesktopCastUrls,
  needsCastRefresh,
  mergeCastDevices,
  tvPositionNow,
  type CastUrls,
  type DesktopCastBridge,
  type DesktopCastDevice,
} from "@/lib/desktop-cast";
import { authorizeOttCast, refreshOttStream } from "@/lib/ott/quota-api";
import { connectRelay, listRegisteredCastDevices } from "@/lib/ott-cloud-relay";

type Phase = "idle" | "scanning" | "picking" | "starting" | "casting" | "error";

type Props = {
  urls: CastUrls;
  title: string;
  contentId: string;
  audience: "student" | "teacher" | "admin";
  /** Called once the TV has accepted the video: count the view and pause the local player. */
  holdLocal: () => () => void;
  /** Offline Windows cast starts the temporary LAN endpoint only after Cast is pressed. */
  prepareCast?: () => Promise<CastUrls | null>;
  onCastStarted: (deviceName: string) => void;
  /** NEW-CAST-01: the local player's position; the TV starts there. */
  getStartTime: () => number;
  /** Twice a second while casting: where the TV is, so the player's bar and time follow it. */
  onTvProgress: (tv: { position: number; duration: number | null; playing: boolean }) => void;
  /** Casting ended (stopped here, on the TV, or lost): the TV's last position, for the local player to resume. */
  onCastEnded: (lastPosition: number | null) => void;
};

type TvClock = { currentTime: number; at: number; playing: boolean; duration: number | null };

const BTN =
  "inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-sm font-bold text-white hover:bg-white/25 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white disabled:opacity-50";

/** S-03: Cast button + panel for the Windows app player. The TV connection lives in the Electron main process. */
export function DesktopCastControl({
  urls,
  title,
  contentId,
  audience,
  holdLocal,
  prepareCast,
  onCastStarted,
  getStartTime,
  onTvProgress,
  onCastEnded,
}: Props) {
  const bridge = getDesktopCastBridge();
  const root = useRef<HTMLDivElement>(null);
  const restore = useRef<(() => void) | null>(null);
  const [muted, setMuted] = useState<boolean>();
  const [phase, setPhase] = useState<Phase>("idle");
  const [devices, setDevices] = useState<DesktopCastDevice[]>([]);
  const [device, setDevice] = useState<DesktopCastDevice | null>(null);
  const [playerState, setPlayerState] = useState("");
  /** TV volume 0–100 as the TV reports it; null until it does. */
  const [tvVolume, setTvVolume] = useState<number | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const urlsRef = useRef(urls);
  const castingRef = useRef(false);
  const tvErrorReportedRef = useRef(false);
  const onCastStartedRef = useRef(onCastStarted);
  const callbacksRef = useRef({ getStartTime, onTvProgress, onCastEnded });
  const clockRef = useRef<TvClock | null>(null);
  const cloudRef = useRef<ReturnType<typeof connectRelay> | null>(null);
  const cloudDeviceRef = useRef<string | null>(null);

  useEffect(() => {
    urlsRef.current = urls;
  }, [urls]);
  useEffect(() => {
    if (phase !== "casting") return;
    const timer = window.setInterval(() => {
      if (!needsCastRefresh(urlsRef.current)) return;
      void refreshOttStream(audience, contentId).then(async (fresh) => {
        const picked = fresh?.ok ? pickDesktopCastUrls(fresh.data) : null;
        if (!picked) return;
        urlsRef.current = picked;
        if (cloudRef.current && cloudDeviceRef.current) {
          cloudRef.current.send({ type: "REFRESH_SIGNED_URL", deviceId: cloudDeviceRef.current });
          return;
        }
        const position = clockRef.current ? tvPositionNow(clockRef.current) : 0;
        const paused = playerState === "PAUSED";
        await bridge?.start(device?.id || "", {
          url: picked.url,
          fallbackUrl: picked.fallbackUrl,
          title,
          startTime: position,
          posterUrl: picked.posterUrl || null,
        });
        if (paused) await bridge?.control("pause");
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [audience, bridge, contentId, device?.id, phase, playerState, title]);
  useEffect(() => {
    onCastStartedRef.current = onCastStarted;
    callbacksRef.current = { getStartTime, onTvProgress, onCastEnded };
  }, [onCastStarted, getStartTime, onTvProgress, onCastEnded]);

  // Every way casting ends goes through here, so the local player always gets the TV's last spot.
  const endCasting = useCallback(() => {
    if (cloudRef.current) {
      cloudRef.current.send({ type: "STOP", deviceId: cloudDeviceRef.current });
      cloudRef.current.close();
      cloudRef.current = null;
      cloudDeviceRef.current = null;
    }
    void window.viswamDesktop?.ottOffline?.stopCast?.();
    if (!castingRef.current) return;
    castingRef.current = false;
    const clock = clockRef.current;
    clockRef.current = null;
    callbacksRef.current.onCastEnded(clock ? tvPositionNow(clock) : null);
  }, []);

  const fail = useCallback(
    (code: string) => {
      // After a TV error the session is still open; Retry or Close ends it.
      restore.current?.();
      restore.current = null;
      if (code !== "TV_ERROR") endCasting();
      if (prepareCast) void window.viswamDesktop?.ottOffline?.stopCast?.();
      setErrorCode(code);
      setPhase("error");
    },
    [endCasting, prepareCast],
  );

  useEffect(() => {
    if (phase !== "casting") return undefined;
    const id = window.setInterval(() => {
      const clock = clockRef.current;
      if (clock) {
        callbacksRef.current.onTvProgress({ position: tvPositionNow(clock), duration: clock.duration, playing: clock.playing });
      }
    }, 500);
    return () => window.clearInterval(id);
  }, [phase]);

  useEffect(() => {
    if (!bridge) return undefined;
    return bridge.onStatus((status) => {
      if (status.state === "status") {
        setPlayerState(status.playerState);
        const prev = clockRef.current;
        if (prev && castingRef.current) {
          clockRef.current = {
            currentTime: typeof status.currentTime === "number" ? status.currentTime : tvPositionNow(prev),
            at: Date.now(),
            playing: status.playerState === "PLAYING",
            duration: status.duration || prev.duration,
          };
        }
        // The TV repeats the error on later updates; report it once per load (as on mobile).
        if (status.idleReason === "ERROR" && !tvErrorReportedRef.current) {
          tvErrorReportedRef.current = true;
          fail("TV_ERROR");
        }
        return;
      }
      if (status.state === "volume") {
        setMuted(status.muted);
        setTvVolume(Math.round(status.level * 100));
        return;
      }
      if (!castingRef.current) return;
      endCasting();
      if (status.reason === "DISCONNECTED" || status.reason === "PROTOCOL_ERROR") {
        fail("CONNECT_FAILED");
      } else {
        setNote(status.reason === "ENDED_ON_TV" ? "Casting ended on the TV." : null);
        setPhase("idle");
      }
    });
  }, [bridge, endCasting, fail]);

  // Leaving the player stops the TV: the controls live here (V-S02: once the app/player closes, it's done).
  useEffect(
    () => () => {
      if (castingRef.current || restore.current) void bridge?.control("stop");
      restore.current = null;
    },
    [bridge],
  );

  const scanning = useRef(false);
  const cancelScan = useCallback(() => {
    scanning.current = false;
    void bridge?.cancel?.();
    if (prepareCast) void window.viswamDesktop?.ottOffline?.stopCast?.();
  }, [bridge, prepareCast]);
  useEffect(() => {
    const off = bridge?.onFound?.(next => {
      if (!scanning.current) return;
      setDevices(prev => [...prev.filter(d => d.id !== next.id && d.id !== next.replaces), next]);
      setPhase("picking");
    });
    return () => { off?.(); cancelScan(); };
  }, [bridge, cancelScan]);
  const scan = useCallback(async () => {
    setNote(null);
    setErrorCode(null);
    const allowed = await authorizeOttCast(audience, contentId);
    if (!allowed.ok) return fail("CASTING_DISABLED");
    if (prepareCast) {
      const prepared = await prepareCast().catch(() => null);
      if (!prepared?.url) return fail("LOAD_FAILED");
      urlsRef.current = prepared;
    }
    setPhase("scanning");
    scanning.current = true;
    setDevices([]);
    const lanOnly = urlsRef.current.url.startsWith("http://");
    const registered = lanOnly ? [] : await listRegisteredCastDevices().catch(() => []);
    const res = bridge ? await bridge.discover().catch(() => null) : { ok: true, devices: [] };
    if (!scanning.current || res?.code === "CANCELLED") return;
    scanning.current = false;
    if ((!res || !res.ok) && registered.length === 0) return fail("DISCOVERY_FAILED");
    const found = mergeCastDevices(res?.devices || [], registered);
    if (found.length === 0) return fail("NO_DEVICES");
    setDevices(found);
    setPhase("picking");
  }, [audience, bridge, contentId, fail, prepareCast]);

  const castTo = useCallback(
    async (target: DesktopCastDevice) => {
      const allowed = await authorizeOttCast(audience, contentId);
      if (!allowed.ok) return fail("CASTING_DISABLED");
      if (target.id.startsWith("cloud:")) {
        scanning.current = false;
        setDevice(target);
        setErrorCode(null);
        setPhase("starting");
        restore.current = holdLocal();
        const deviceId = target.id.slice("cloud:".length);
        cloudRef.current?.close();
        const session = connectRelay("sender", `sender-${crypto.randomUUID()}`, "SkillHour");
        cloudRef.current = session;
        cloudDeviceRef.current = deviceId;
        session.onMessage((message) => {
          if (message.type !== "STATE" || message.deviceId !== deviceId) return;
          const position = Number(message.position) || 0;
          const duration = Number(message.duration) || null;
          clockRef.current = { currentTime: position, at: Date.now(), playing: message.playing === true, duration };
          callbacksRef.current.onTvProgress({ position, duration, playing: message.playing === true });
          setPlayerState(message.playing === true ? "PLAYING" : "PAUSED");
          if (message.stopped === true) endCasting();
        });
        const startTime = Math.max(0, callbacksRef.current.getStartTime() - CAST_HANDOFF_REWIND_S);
        window.setTimeout(() => {
          if (!session.send({ type: "LOAD_MEDIA", deviceId, contentId, position: startTime })) fail("CONNECT_FAILED");
        }, 400);
        restore.current = null;
        castingRef.current = true;
        setPhase("casting");
        onCastStartedRef.current(target.name);
        return;
      }
      if (!bridge) return fail("CONNECT_FAILED");
      scanning.current = false;
      setDevice(target);
      setErrorCode(null);
      setPhase("starting");
      setMuted(undefined);
      setNote(null);
      restore.current = holdLocal();
      let next = urlsRef.current;
      if (needsCastRefresh(next)) {
        const fresh = await refreshOttStream(audience, contentId).catch(() => null);
        const picked = fresh?.ok ? pickDesktopCastUrls(fresh.data) : null;
        if (!restore.current) return;
        if (!picked || needsCastRefresh(picked)) return fail("LINK_EXPIRED");
        next = picked;
        urlsRef.current = picked;
      }
      tvErrorReportedRef.current = false;
      setTvVolume(null);
      // A Retry replaces the old TV session; its end must not reset this new start.
      castingRef.current = false;
      clockRef.current = null;
      const startTime = Math.max(0, callbacksRef.current.getStartTime() - CAST_HANDOFF_REWIND_S);
      const res = await bridge.start(target.id, {
        url: next.url,
        fallbackUrl: next.fallbackUrl,
        title,
        startTime,
        posterUrl: next.posterUrl || null,
      }).catch(() => null);
      if (!restore.current) return;
      if (!res) return fail("CONNECT_FAILED");
      if (!res.ok) return fail(res.code === "CONNECT_FAILED" ? "CONNECT_FAILED" : "LOAD_FAILED");
      restore.current = null;
      castingRef.current = true;
      // Until the TV reports, it is loading at startTime.
      clockRef.current = { currentTime: startTime, at: Date.now(), playing: false, duration: null };
      setPlayerState("BUFFERING");
      setPhase("casting");
      onCastStartedRef.current(target.name);
    },
    [audience, bridge, contentId, fail, title, holdLocal],
  );

  const stop = useCallback(async () => {
    endCasting();
    setPhase("idle");
    await bridge?.control("stop");
  }, [bridge, endCasting]);
  useEffect(() => {
    if (phase !== "casting") return;
    const timer = window.setInterval(() => {
      void authorizeOttCast(audience, contentId).then((allowed) => {
        if (!allowed.ok) void stop();
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [audience, contentId, phase, stop]);

  const control = useCallback(async (action: Parameters<DesktopCastBridge["control"]>[0], value?: number | boolean) => {
    if (cloudRef.current && cloudDeviceRef.current) {
      const type = action === "play" ? "PLAY" : action === "pause" ? "PAUSE" : action === "seek" ? "SEEK" : action === "mute" ? "MUTE" : action === "volume" ? "VOLUME" : action === "stop" ? "STOP" : "GET_STATUS";
      cloudRef.current.send({
        type,
        deviceId: cloudDeviceRef.current,
        position: typeof value === "number" ? value : 0,
        muted: value === true,
        level: typeof value === "number" ? value : 1,
      });
      return;
    }
    const result = await bridge?.control(action, value).catch(() => null);
    setNote(result?.ok ? null : "TV control unavailable. Try again.");
  }, [bridge]);
  const previous = useRef(phase);
  useEffect(() => {
    if (phase === "idle" && previous.current !== phase) root.current?.querySelector("button")?.focus();
    if (["picking", "casting", "error"].includes(phase)) root.current?.querySelector<HTMLElement>("section button")?.focus();
    previous.current = phase;
  }, [phase]);
  useEffect(() => {
    if (!bridge || phase === "idle") return;
    const key = (e: KeyboardEvent) => {
      const inside = root.current?.contains(document.activeElement);
      const buttons = Array.from(root.current?.querySelectorAll<HTMLElement>("section button:enabled,section input") ?? []);
      const i = buttons.indexOf(document.activeElement as HTMLElement);
      if (e.key === "Escape" && (phase === "picking" || phase === "scanning" || phase === "error")) {
        cancelScan();
        if (castingRef.current) void stop(); else setPhase("idle");
      } else if (inside && buttons.length && /^Arrow(Up|Down|Left|Right)$/.test(e.key)) {
        if (document.activeElement instanceof HTMLInputElement && /Left|Right/.test(e.key)) return;
        buttons[(i + (/Up|Left/.test(e.key) ? -1 : 1) + buttons.length) % buttons.length].focus();
      } else if (phase === "casting") {
        if (e.key === "MediaPlayPause") void control(playerState === "PAUSED" ? "play" : "pause");
        else if (e.key === "MediaStop") void stop();
        else if (e.key === "AudioVolumeMute" && muted !== undefined) void control("mute", !muted);
        else if (/^AudioVolume(Up|Down)$/.test(e.key) && tvVolume != null)
          void control("volume", Math.min(100, Math.max(0, tvVolume + (e.key.endsWith("Up") ? 5 : -5))) / 100);
        else if (/^Media(Rewind|FastForward)$/.test(e.key) && clockRef.current)
          void control("seek", Math.max(0, tvPositionNow(clockRef.current) + (e.key === "MediaRewind" ? -10 : 10)));
        else return;
      } else return;
      e.preventDefault();
      e.stopPropagation();
    };
    window.addEventListener("keydown", key, true);
    return () => window.removeEventListener("keydown", key, true);
  }, [phase, bridge, cancelScan, stop, control, playerState, muted, tvVolume]);

  if (!bridge) return null;
  const retry = () => (device && errorCode !== "NO_DEVICES" && errorCode !== "DISCOVERY_FAILED" ? castTo(device) : scan());
  const paused = playerState === "PAUSED";

  return (
    <div ref={root} className="relative shrink-0">
      <button
        type="button"
        className={BTN}
        onClick={() => (phase === "idle" ? void scan() : undefined)}
        disabled={phase === "scanning" || phase === "starting"}
        aria-expanded={phase !== "idle"}
        aria-label={phase === "casting" ? `Casting to ${device?.name || "TV"}` : "Cast to TV"}
      >
        <Cast className="h-5 w-5" aria-hidden />
        {phase === "casting" ? "On TV" : "Cast"}
      </button>

      {phase !== "idle" || note ? (
        <section
          aria-live="polite"
          className="absolute right-0 top-full z-20 mt-2 w-80 rounded-xl border border-white/15 bg-slate-900 p-4 text-sm text-white shadow-xl"
        >
          {phase === "casting" && note && <p role="alert">{note}</p>}
          {phase === "casting" && muted !== undefined && <button type="button" className={BTN} onClick={() => void control("mute", !muted)}>{muted ? "Unmute" : "Mute"}</button>}
          {phase === "idle" && note ? (
            <div className="flex items-start justify-between gap-3">
              <p>{note}</p>
              <button type="button" onClick={() => setNote(null)} aria-label="Dismiss" className="text-white/70 hover:text-white">
                <X className="h-4 w-4" aria-hidden />
              </button>
            </div>
          ) : null}

          {phase === "scanning" || phase === "starting" ? (
            <p className="flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              {phase === "scanning" ? "Looking for TVs on this Wi‑Fi…" : `Starting on ${device?.name || "the TV"}…`}
            </p>
          ) : null}

          {phase === "picking" ? (
            <>
              <h3 className="mb-2 font-semibold">Choose a TV</h3>
              <ul className="space-y-1">
                {devices.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => void castTo(d)}
                      className="w-full rounded-lg px-3 py-2 text-left hover:bg-white/10 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white"
                    >
                      {d.name}
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => { cancelScan(); setPhase("idle"); }} className="mt-3 text-white/70 underline hover:text-white">
                Cancel
              </button>
            </>
          ) : null}

          {phase === "casting" ? (
            <>
              <p className="mb-3">
                Playing on <strong>{device?.name || "TV"}</strong>
                {playerState === "BUFFERING" ? " (loading…)" : ""}
              </p>
              <div className="flex gap-2">
                <button type="button" className={BTN} onClick={() => void control(paused ? "play" : "pause")}>
                  {paused ? <Play className="h-4 w-4" aria-hidden /> : <Pause className="h-4 w-4" aria-hidden />}
                  {paused ? "Play" : "Pause"}
                </button>
                <button type="button" className={BTN} onClick={() => void stop()}>
                  <Square className="h-4 w-4" aria-hidden />
                  Stop casting
                </button>
              </div>
              {tvVolume !== null ? (
                <label className="mt-3 flex items-center gap-2">
                  <Volume2 className="h-4 w-4 shrink-0" aria-hidden />
                  <span className="sr-only">TV volume</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    value={tvVolume}
                    aria-valuetext={`${tvVolume}%`}
                    onChange={(e) => {
                      const next = Number(e.target.value);
                      setTvVolume(next);
                      void control("volume", next / 100);
                    }}
                    className="w-full accent-white"
                  />
                  <span className="w-10 text-right tabular-nums">{tvVolume}%</span>
                </label>
              ) : null}
            </>
          ) : null}

          {phase === "error" && errorCode ? (
            <div role="alert">
              <h3 className="mb-1 font-semibold">Couldn't play on the TV</h3>
              <p className="text-white/85">{desktopCastErrorText(errorCode)}</p>
              <p className="mt-1 text-xs text-white/60">Code: {errorCode}</p>
              <div className="mt-3 flex gap-2">
                <button type="button" className={BTN} onClick={() => void retry()}>
                  Retry
                </button>
                <button
                  type="button"
                  className={BTN}
                  onClick={() => (errorCode === "TV_ERROR" ? void stop() : setPhase("idle"))}
                >
                  Close
                </button>
              </div>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
