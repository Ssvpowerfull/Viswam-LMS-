import { useCallback, useRef, useState, type ReactNode } from "react";
import { AlertCircle, Shield } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  isBunnyStreamEmbedPlaybackUrl,
  isProgressiveVideoPlaybackUrl,
} from "@/lib/ott-catalog-playback";
import { FULLSCREEN_PLAYER_DIALOG } from "@/lib/fullscreen-dialog-class";
import { PlayerChrome } from "@/components/ott/PlayerChrome";
import { useOttWatchProgress } from "@/hooks/use-ott-watch-progress";
import type { OttProgressAudience } from "@/lib/ott/watch-progress-api";

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
  screenProtectionEnabled?: boolean;
  /** Omit to skip watch-progress reporting (e.g. admin/super-admin previews). Only the
   * progressive-video branch reports — the Bunny iframe embed has no accessible player API. */
  contentId?: string | null;
  audience?: OttProgressAudience | null;
  subjectId?: string;
};

const PLAYER_DIALOG_CLASS = FULLSCREEN_PLAYER_DIALOG;

function Stage({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 h-full w-full bg-black">{children}</div>;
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
  const [loadError, setLoadError] = useState<string | null>(null);
  const progress = useOttWatchProgress({ audience, contentId, title, subjectId });

  const notifyStart = useCallback(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    onPlaybackStarted?.();
  }, [onPlaybackStarted]);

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
                  key={playbackUrl}
                  title={title}
                  src={playbackUrl}
                  className="absolute inset-0 h-full w-full border-0 bg-black"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  onLoad={notifyStart}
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
                  onPlay={notifyStart}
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
