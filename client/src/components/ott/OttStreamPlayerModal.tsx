import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Shield } from "lucide-react";
import playerjs, { type TimeUpdateData } from "player.js";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  isBunnyStreamEmbedPlaybackUrl,
  isProgressiveVideoPlaybackUrl,
} from "@/lib/ott-catalog-playback";
import { FULLSCREEN_PLAYER_DIALOG } from "@/lib/fullscreen-dialog-class";
import { PlayerChrome } from "@/components/ott/PlayerChrome";
import { useOttWatchProgress } from "@/hooks/use-ott-watch-progress";
import type { OttProgressAudience } from "@/lib/ott/watch-progress-api";
import { parsePlayerTiming } from "@/lib/ott/player-timing";
import { noteModuleUsagePlayback } from "@/hooks/use-module-usage-tracker";

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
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
  const onPlaybackStartedRef = useRef(onPlaybackStarted);
  useEffect(() => {
    onPlaybackStartedRef.current = onPlaybackStarted;
  }, [onPlaybackStarted]);
  // Dialog portals mount their children after the parent's first effect. A
  // callback ref makes player setup run when the iframe actually becomes available.
  const [bunnyIframe, setBunnyIframe] = useState<HTMLIFrameElement | null>(null);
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
    const iframe = bunnyIframe;
    if (!open || !iframe || !bunnyPlaybackUrl || !isBunnyStreamEmbedPlaybackUrl(bunnyPlaybackUrl)) {
      return;
    }

    const player = new playerjs.Player(iframe);
    const handlePlay = () => {
      noteModuleUsagePlayback(true);
      notifyStart();
    };
    const handleTimeUpdate = (data: TimeUpdateData) => {
      const timing = parsePlayerTiming(data);
      if (timing) progress.recordTimeUpdate(timing.seconds, timing.duration);
    };
    const handlePause = () => {
      noteModuleUsagePlayback(false);
      progress.forceFlush();
    };
    const handleEnded = () => {
      noteModuleUsagePlayback(false);
      progress.forceFlush();
    };

    // Subscribe right away: player.js queues listeners until the embed reports
    // ready, so nothing depends on the `ready` callback itself firing.
    player.on("play", handlePlay);
    player.on("timeupdate", handleTimeUpdate);
    player.on("pause", handlePause);
    player.on("ended", handleEnded);

    return () => {
      noteModuleUsagePlayback(false);
      progress.forceFlush();
      player.off("play", handlePlay);
      player.off("timeupdate", handleTimeUpdate);
      player.off("pause", handlePause);
      player.off("ended", handleEnded);
    };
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
      <DialogContent className={PLAYER_DIALOG_CLASS}>
        <PlayerChrome title={title} onClose={onClose}>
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
                  ref={setBunnyIframe}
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
                    noteModuleUsagePlayback(true);
                    notifyStart();
                  }}
                  onTimeUpdate={progress.onTimeUpdate}
                  onPause={progress.onPause}
                  onEnded={progress.onEnded}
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
          {screenProtectionEnabled ? (
            <div
              className="pointer-events-none absolute bottom-4 left-4 z-10 flex items-center gap-2 rounded-full border border-emerald-400/30 bg-black/70 px-3 py-1.5 text-xs font-semibold text-emerald-100"
              aria-label="Screen sharing blocked"
            >
              <Shield className="h-3.5 w-3.5" />
              Protected
            </div>
          ) : null}
        </PlayerChrome>
      </DialogContent>
    </Dialog>
  );
}
