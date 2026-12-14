import { useCallback, useEffect, useRef, useState } from "react";
import { Cast, Loader2, Pause, Play, Square, Volume2, X } from "lucide-react";
import {
  CAST_HANDOFF_REWIND_S,
  desktopCastErrorText,
  getDesktopCastBridge,
  pickDesktopCastUrls,
  signedLinkExpiresSoon,
  tvPositionNow,
  type CastUrls,
  type DesktopCastDevice,
} from "@/lib/desktop-cast";
import { refreshOttStream } from "@/lib/ott/quota-api";

type Phase = "idle" | "scanning" | "picking" | "starting" | "casting" | "error";

type Props = {
  urls: CastUrls;
  title: string;
  contentId: string;
  audience: "student" | "teacher" | "admin";
  /** Called once the TV has accepted the video: count the view and pause the local player. */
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
  onCastStarted,
  getStartTime,
  onTvProgress,
  onCastEnded,
}: Props) {
  const bridge = getDesktopCastBridge();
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

  useEffect(() => {
    urlsRef.current = urls;
  }, [urls]);
  useEffect(() => {
    onCastStartedRef.current = onCastStarted;
    callbacksRef.current = { getStartTime, onTvProgress, onCastEnded };
  }, [onCastStarted, getStartTime, onTvProgress, onCastEnded]);

  // Every way casting ends goes through here, so the local player always gets the TV's last spot.
  const endCasting = useCallback(() => {
    if (!castingRef.current) return;
    castingRef.current = false;
    const clock = clockRef.current;
    clockRef.current = null;
    callbacksRef.current.onCastEnded(clock ? tvPositionNow(clock) : null);
  }, []);

  const fail = useCallback(
    (code: string) => {
      // After a TV error the session is still open; Retry or Close ends it.
      if (code !== "TV_ERROR") endCasting();
      setErrorCode(code);
      setPhase("error");
    },
    [endCasting],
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
      if (castingRef.current) void bridge?.control("stop");
    },
    [bridge],
  );

  const scan = useCallback(async () => {
    if (!bridge) return;
    setNote(null);
    setErrorCode(null);
    setPhase("scanning");
    const res = await bridge.discover();
    if (!res.ok) return fail("DISCOVERY_FAILED");
    const found = res.devices || [];
    if (found.length === 0) return fail("NO_DEVICES");
    setDevices(found);
    setPhase("picking");
  }, [bridge, fail]);

  const castTo = useCallback(
    async (target: DesktopCastDevice) => {
      if (!bridge) return;
      setDevice(target);
      setErrorCode(null);
      setPhase("starting");
      let next = urlsRef.current;
      if (signedLinkExpiresSoon(next.url)) {
        const fresh = await refreshOttStream(audience, contentId).catch(() => null);
        const picked = fresh?.ok ? pickDesktopCastUrls(fresh.data) : null;
        if (!picked) return fail("LINK_EXPIRED");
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
      });
      if (!res.ok) return fail(res.code === "CONNECT_FAILED" ? "CONNECT_FAILED" : "LOAD_FAILED");
      castingRef.current = true;
      // Until the TV reports, it is loading at startTime.
      clockRef.current = { currentTime: startTime, at: Date.now(), playing: false, duration: null };
      setPlayerState("BUFFERING");
      setPhase("casting");
      onCastStartedRef.current(target.name);
    },
    [audience, bridge, contentId, fail, title],
  );

  const stop = useCallback(async () => {
    endCasting();
    setPhase("idle");
    await bridge?.control("stop");
  }, [bridge, endCasting]);

  if (!bridge) return null;
  const retry = () => (device && errorCode !== "NO_DEVICES" && errorCode !== "DISCOVERY_FAILED" ? castTo(device) : scan());
  const paused = playerState === "PAUSED";

  return (
    <div className="relative shrink-0">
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
              <button type="button" onClick={() => setPhase("idle")} className="mt-3 text-white/70 underline hover:text-white">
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
                <button type="button" className={BTN} onClick={() => void bridge.control(paused ? "play" : "pause")}>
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
                      void bridge.control("volume", next / 100);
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
