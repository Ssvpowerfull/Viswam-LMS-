import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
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

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
  /** Kept for API parity with mobile; screen protection is mobile-only (not EXE). */
  screenProtectionEnabled?: boolean;
  /** Reports progress for both progressive video and Bunny embeds when supplied. */
  contentId?: string | null;
  audience?: OttProgressAudience | null;
  subjectId?: string;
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
  contentId,
  audience,
  subjectId,
}: Props) {
  const startedRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const bunnyPlayerRef = useRef<Player | null>(null);
  const [playing, setPlaying] = useState(false);
  const [ready, setReady] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const onPlaybackStartedRef = useRef(onPlaybackStarted);
  // Always clear — school screen protection must not blank EXE windows.
  useDesktopScreenProtection(false);
  void screenProtectionEnabled;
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
    () => (playbackUrl && isBunnyStreamEmbedPlaybackUrl(playbackUrl)
      ? enableBunnyPlayerApi(playbackUrl)
      : playbackUrl),
    [playbackUrl],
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
  }, [open, playbackUrl]);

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
        <PlayerChrome title={title} onClose={onClose} controls={playbackUrl && !loadError &&
          (isBunnyStreamEmbedPlaybackUrl(playbackUrl) || isProgressiveVideoPlaybackUrl(playbackUrl)) ? (
            <OttPlaybackControls playing={playing} ready={ready} position={position} duration={duration}
              onToggle={togglePlayback} onSkip={skip} onSeek={seekTo} />
          ) : undefined}>
          {playbackUrl ? (
            loadError ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
                <AlertCircle className="h-10 w-10 text-red-400" aria-hidden />
                <p className="text-sm">{loadError}</p>
                <p className="text-xs text-white/50">
                  Try Sync to cloud in the catalog, then preview again.
                </p>
              </div>
            ) : isBunnyStreamEmbedPlaybackUrl(playbackUrl) ? (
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
            ) : isProgressiveVideoPlaybackUrl(playbackUrl) ? (
              <Stage>
                <video
                  ref={videoRef}
                  key={contentId || playbackUrl}
                  src={playbackUrl}
                  className="absolute inset-0 h-full w-full bg-black object-contain"
                  controls
                  controlsList="nodownload noplaybackrate"
                  disablePictureInPicture
                  autoPlay
                  playsInline
                  onContextMenu={(e) => e.preventDefault()}
                  onPlay={() => {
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
