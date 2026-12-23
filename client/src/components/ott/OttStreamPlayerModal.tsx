import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Cast } from "lucide-react";
import playerjs, { type Player, type TimeUpdateData } from "player.js";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  isBunnyStreamEmbedPlaybackUrl,
  isProgressiveVideoPlaybackUrl,
} from "@/lib/ott-catalog-playback";
import { FULLSCREEN_PLAYER_DIALOG } from "@/lib/fullscreen-dialog-class";
import { PlayerChrome } from "@/components/ott/PlayerChrome";
import { OttPlaybackControls } from "@/components/ott/OttPlaybackControls";
import { useOttWatchProgress } from "@/hooks/use-ott-watch-progress";
import type { OttProgressAudience } from "@/lib/ott/watch-progress-api";
import { parsePlayerTiming } from "@/lib/ott/player-timing";
import { noteModuleUsagePlayback } from "@/hooks/use-module-usage-tracker";
import { useDesktopScreenProtection } from "@/hooks/use-desktop-screen-protection";
import { DesktopCastControl } from "@/components/ott/DesktopCastControl";
import { CAST_HANDOFF_REWIND_S, getDesktopCastBridge, type CastUrls } from "@/lib/desktop-cast";
import { isOttCastingAllowed, resolveAllowCasting } from "@/lib/ott-cast-policy";
import { createStreamRenewal } from "@/lib/ott-stream-renewal";

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
  /** Screen protection itself is mobile-only (not EXE). */
  screenProtectionEnabled?: boolean;
  /** Independent casting permission. Omit to keep the previous protection-off Cast rule. */
  allowCastingEnabled?: boolean;
  /** Reports progress for both progressive video and Bunny embeds when supplied. */
  contentId?: string | null;
  audience?: OttProgressAudience | null;
  subjectId?: string;
  /** S-03: TV-loadable URLs from the stream response; shows Cast in the Windows app when allowed. */
  castUrls?: CastUrls | null;
};

const PLAYER_DIALOG_CLASS = FULLSCREEN_PLAYER_DIALOG;

function Stage({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 h-full w-full bg-black">{children}</div>;
}

function enableBunnyPlayerApi(url: string): string {
  try {
    const parsed = new URL(url);
    parsed.searchParams.set("playerjs", "true");
    return parsed.toString();
  } catch {
    const separator = url.includes("?") ? "&" : "?";
    return `${url}${separator}playerjs=true`;
  }
}

/** Bunny Stream embed player for online OTT streaming (web / desktop). */
export function OttStreamPlayerModal({
  open,
  title,
  playbackUrl,
  onClose,
  onPlaybackStarted,
  screenProtectionEnabled = false,
  allowCastingEnabled,
  contentId,
  audience,
  subjectId,
  castUrls,
}: Props) {
  const startedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const bunnyPlayerRef = useRef<Player | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  // NEW-CAST-01: while casting the TV is the player; this mirrors it and the controls drive it.
  const [tv, setTv] = useState<{ name: string; position: number; duration: number | null; playing: boolean } | null>(null);
  const [liveUrl, setLiveUrl] = useState(playbackUrl);
  const castingRef = useRef(false);
  const positionRef = useRef(0);
  positionRef.current = position;
  const onPlaybackStartedRef = useRef(onPlaybackStarted);
  // Always clear — school screen protection must not blank EXE windows.
  useDesktopScreenProtection(false);
  useEffect(() => {
    onPlaybackStartedRef.current = onPlaybackStarted;
  }, [onPlaybackStarted]);
  // Dialog portals mount their children after the parent's first effect. A
  // callback ref makes player setup run when the iframe actually becomes available.
  const [bunnyIframe, setBunnyIframe] = useState<HTMLIFrameElement | null>(null);
  const bunnyCleanupRef = useRef<(() => void) | null>(null);
  const attachBunnyIframe = useCallback((iframe: HTMLIFrameElement | null) => {
    // React detaches refs before removing the iframe. Player.js off() sends
    // postMessage, so unsubscribe here while contentWindow still exists.
    if (!iframe) bunnyCleanupRef.current?.();
    setBunnyIframe(iframe);
  }, []);
  const [loadError, setLoadError] = useState<string | null>(null);
  const progress = useOttWatchProgress({ audience, contentId, title, subjectId });
  const bunnyPlaybackUrl = useMemo(
    () => (liveUrl && isBunnyStreamEmbedPlaybackUrl(liveUrl)
      ? enableBunnyPlayerApi(liveUrl)
      : liveUrl),
    [liveUrl],
  );

  const notifyStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    onPlaybackStartedRef.current?.();
  }, []);

  useEffect(() => {
    startedRef.current = false;
    setLoadError(null);
    setPlaying(false);
    setReady(false);
    setPosition(0);
    setDuration(0);
    setTv(null);
    castingRef.current = false;
    setLiveUrl(playbackUrl);
  }, [open, playbackUrl]);

  useEffect(() => {
    if (!open || !contentId || !audience || audience === "super-admin" || !liveUrl) return;
    const renewal = createStreamRenewal(audience, contentId);
    const sessionStarted = Date.now();
    renewal.schedule(
      liveUrl,
      (next) => {
        const video = videoRef.current;
        const position = video?.currentTime || positionRef.current;
        const paused = video ? video.paused : !playing;
        setLiveUrl(next);
        window.setTimeout(() => {
          if (!videoRef.current) return;
          videoRef.current.currentTime = position;
          if (!paused) void videoRef.current.play().catch(() => undefined);
        }, 0);
        renewal.schedule(next, () => undefined, onClose);
      },
      onClose,
    );
    const reauth = window.setInterval(() => {
      if (Date.now() - sessionStarted < 8 * 60 * 60 * 1000) return;
      void renewal.renew().then((next) => {
        if (!next) onClose();
      });
    }, 60_000);
    const wake = () => {
      if (document.visibilityState === "visible") {
        void renewal.renew().then((next) => {
          if (next) setLiveUrl(next);
        });
      }
    };
    document.addEventListener("visibilitychange", wake);
    return () => {
      renewal.stop();
      window.clearInterval(reauth);
      document.removeEventListener("visibilitychange", wake);
    };
  }, [audience, contentId, liveUrl, onClose, open, playing]);

  useEffect(() => {
    const iframe = bunnyIframe;
    if (!open || !iframe?.isConnected || !bunnyPlaybackUrl || !isBunnyStreamEmbedPlaybackUrl(bunnyPlaybackUrl)) {
      return;
    }

    const player = new playerjs.Player(iframe);
    bunnyPlayerRef.current = player;
    let disposed = false;
    const handleReady = () => {
      if (disposed) return;
      setReady(true);
      player.getDuration((value) => {
        if (!disposed && Number.isFinite(Number(value)) && Number(value) > 0) setDuration(Number(value));
      });
      player.getCurrentTime((value) => {
        if (!disposed && Number.isFinite(Number(value)) && Number(value) >= 0) setPosition(Number(value));
      });
      player.getPaused((paused) => { if (!disposed) setPlaying(!paused); });
    };
    const handlePlay = () => {
      if (disposed) return;
      // One player at a time: the TV has the video.
      if (castingRef.current) {
        player.pause();
        return;
      }
      setPlaying(true);
      setReady(true);
      noteModuleUsagePlayback(true);
      notifyStart();
    };
    const handleTimeUpdate = (data: TimeUpdateData) => {
      if (disposed) return;
      const timing = parsePlayerTiming(data);
      if (timing) {
        setReady(true);
        setPosition(timing.seconds);
        if (timing.duration > 0) setDuration(timing.duration);
        progress.recordTimeUpdate(timing.seconds, timing.duration);
      }
    };
    const handlePause = () => {
      if (disposed) return;
      setPlaying(false);
      noteModuleUsagePlayback(false);
      progress.forceFlush();
    };
    const handleEnded = () => {
      if (disposed) return;
      setPlaying(false);
      noteModuleUsagePlayback(false);
      progress.forceFlush();
    };

    // Subscribe right away: player.js queues listeners until the embed reports
    // ready, so nothing depends on the `ready` callback itself firing.
    player.on("ready", handleReady);
    player.on("play", handlePlay);
    player.on("timeupdate", handleTimeUpdate);
    player.on("pause", handlePause);
    player.on("ended", handleEnded);

    const cleanup = () => {
      if (disposed) return;
      disposed = true;
      if (bunnyCleanupRef.current === cleanup) bunnyCleanupRef.current = null;
      if (bunnyPlayerRef.current === player) bunnyPlayerRef.current = null;
      noteModuleUsagePlayback(false);
      progress.forceFlush();
      if (iframe.contentWindow) {
        player.off("ready", handleReady);
        player.off("play", handlePlay);
        player.off("timeupdate", handleTimeUpdate);
        player.off("pause", handlePause);
        player.off("ended", handleEnded);
      }
    };
    bunnyCleanupRef.current = cleanup;
    return cleanup;
  }, [
    bunnyIframe,
    bunnyPlaybackUrl,
    notifyStart,
    open,
    progress.forceFlush,
    progress.recordTimeUpdate,
  ]);

  useEffect(() => {
    if (!open) {
      noteModuleUsagePlayback(false);
      progress.forceFlush();
      startedRef.current = false;
      setLoadError(null);
    }
  }, [open, progress.forceFlush]);

  const seekTo = (seconds: number) => {
    if (!ready || duration <= 0 || !Number.isFinite(seconds)) return;
    const target = Math.max(0, Math.min(duration, seconds));
    if (videoRef.current) videoRef.current.currentTime = target;
    else bunnyPlayerRef.current?.setCurrentTime(target);
    setPosition(target);
  };

  const skip = (seconds: number) => {
    if (videoRef.current) seekTo(videoRef.current.currentTime + seconds);
    else {
      const player = bunnyPlayerRef.current;
      player?.getCurrentTime((current) => {
        if (bunnyPlayerRef.current === player) seekTo(Number(current) + seconds);
      });
    }
  };

  const togglePlayback = () => {
    const video = videoRef.current;
    if (video) {
      if (video.paused) {
        void video.play().catch(() => setLoadError("Could not play this video. Check your connection and try again."));
      } else video.pause();
    } else if (playing) bunnyPlayerRef.current?.pause();
    else bunnyPlayerRef.current?.play();
  };

  const updateNativeTiming = (video: HTMLVideoElement) => {
    setReady(video.readyState >= 1);
    setPosition(Number.isFinite(video.currentTime) ? video.currentTime : 0);
    setDuration(Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0);
  };

  // Same policy as mobile: no casting when the school protects the screen; super-admin previews don't cast.
  const pauseLocal = () => {
    bunnyPlayerRef.current?.pause();
    videoRef.current?.pause();
  };

  const resumeLocalAt = (seconds: number | null) => {
    if (seconds == null) return;
    const target = Math.max(0, seconds - CAST_HANDOFF_REWIND_S);
    const video = videoRef.current;
    if (video) {
      video.currentTime = target;
      void video.play().catch(() => undefined);
    } else if (bunnyPlayerRef.current) {
      bunnyPlayerRef.current.setCurrentTime(target);
      bunnyPlayerRef.current.play();
    }
    setPosition(target);
  };

  const getStartTime = useCallback(() => positionRef.current, []);
  const onTvProgress = useCallback(
    (next: { position: number; duration: number | null; playing: boolean }) =>
      setTv((cur) => (cur ? { ...cur, ...next } : cur)),
    [],
  );

  const castBridge = getDesktopCastBridge();
  const tvSeek = (seconds: number) => {
    if (!tv) return;
    const max = tv.duration || duration;
    const target = Math.max(0, max > 0 ? Math.min(max, seconds) : seconds);
    setTv({ ...tv, position: target });
    void castBridge?.control("seek", target);
  };
  const tvToggle = () => {
    if (!tv) return;
    setTv({ ...tv, playing: !tv.playing });
    void castBridge?.control(tv.playing ? "pause" : "play");
  };

  const castAudience = audience === "student" || audience === "teacher" || audience === "admin" ? audience : null;
  const castingAllowed = isOttCastingAllowed(resolveAllowCasting(allowCastingEnabled, screenProtectionEnabled), screenProtectionEnabled);
  const castControl = castUrls && castAudience && contentId && castingAllowed ? (
    <DesktopCastControl
      urls={castUrls}
      title={title}
      contentId={contentId}
      audience={castAudience}
      holdLocal={() => {
        const resume = videoRef.current ? !videoRef.current.paused : playing;
        castingRef.current = true;
        pauseLocal();
        return () => {
          castingRef.current = false;
          if (!resume) return;
          if (videoRef.current) void videoRef.current.play().catch(() => setPlaying(false));
          else bunnyPlayerRef.current?.play();
        };
      }}
      onCastStarted={(name) => {
        castingRef.current = true;
        pauseLocal();
        setTv({ name, position: positionRef.current, duration: duration || null, playing: false });
        notifyStart();
      }}
      getStartTime={getStartTime}
      onTvProgress={onTvProgress}
      onCastEnded={(last) => {
        castingRef.current = false;
        setTv(null);
        resumeLocalAt(last);
      }}
    />
  ) : null;

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          startedRef.current = false;
          setLoadError(null);
          onClose();
        }
      }}
    >
      <DialogContent className={PLAYER_DIALOG_CLASS} aria-describedby={undefined}
        onPointerDownOutside={(event) => event.preventDefault()}>
        <PlayerChrome title={title} onClose={onClose} headerRight={castControl} controls={liveUrl && !loadError &&
          (isBunnyStreamEmbedPlaybackUrl(liveUrl) || isProgressiveVideoPlaybackUrl(liveUrl)) ? (
            tv ? (
              <OttPlaybackControls playing={tv.playing} ready position={tv.position} duration={tv.duration || duration}
                onToggle={tvToggle} onSkip={(s) => tvSeek(tv.position + s)} onSeek={tvSeek} />
            ) : (
              <OttPlaybackControls playing={playing} ready={ready} position={position} duration={duration}
                onToggle={togglePlayback} onSkip={skip} onSeek={seekTo} />
            )
          ) : undefined}>
          {tv ? (
            <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3 bg-black/85 text-center text-white">
              <Cast className="h-12 w-12" aria-hidden />
              <p className="text-lg font-semibold">Playing on {tv.name}</p>
              <p className="text-sm text-white/70">Use the controls below to play, pause or skip on the TV.</p>
            </div>
          ) : null}
          {liveUrl ? (
            loadError ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
                <AlertCircle className="h-10 w-10 text-red-400" aria-hidden />
                <p className="text-sm">{loadError}</p>
                <p className="text-xs text-white/50">
                  Try Sync to cloud in the catalog, then preview again.
                </p>
              </div>
            ) : isBunnyStreamEmbedPlaybackUrl(liveUrl) ? (
              <Stage>
                <iframe
                  ref={attachBunnyIframe}
                  key={bunnyPlaybackUrl}
                  title={title}
                  src={bunnyPlaybackUrl || undefined}
                  className="absolute inset-0 h-full w-full border-0 bg-black"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                />
              </Stage>
            ) : isProgressiveVideoPlaybackUrl(liveUrl) ? (
              <Stage>
                <video
                  ref={videoRef}
                  key={contentId || liveUrl}
                  src={liveUrl}
                  className="absolute inset-0 h-full w-full bg-black object-contain"
                  controls
                  controlsList="nodownload noplaybackrate"
                  disablePictureInPicture
                  autoPlay
                  playsInline
                  onContextMenu={(e) => e.preventDefault()}
                  onPlay={(event) => {
                    if (castingRef.current) {
                      event.currentTarget.pause();
                      return;
                    }
                    setPlaying(true);
                    noteModuleUsagePlayback(true);
                    notifyStart();
                  }}
                  onLoadedMetadata={(event) => updateNativeTiming(event.currentTarget)}
                  onDurationChange={(event) => updateNativeTiming(event.currentTarget)}
                  onTimeUpdate={(event) => {
                    updateNativeTiming(event.currentTarget);
                    progress.onTimeUpdate(event);
                  }}
                  onPause={(event) => { setPlaying(false); progress.onPause(event); }}
                  onEnded={(event) => { setPlaying(false); progress.onEnded(event); }}
                  onError={() =>
                    setLoadError(
                      "Could not play this video. Re-sync the file or check your connection.",
                    )
                  }
                />
              </Stage>
            ) : (
              <div className="flex h-full items-center justify-center px-6 text-center text-sm text-white/70">
                This stream format is not supported in the desktop player. Use Sync to cloud or open
                on mobile.
              </div>
            )
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-white/70">
              Stream unavailable.
            </div>
          )}
        </PlayerChrome>
      </DialogContent>
    </Dialog>
  );
}
