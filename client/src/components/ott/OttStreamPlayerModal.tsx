import { useCallback, useRef, useState, type ReactNode } from "react";
import { AlertCircle, ArrowLeft, Shield } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  isBunnyStreamEmbedPlaybackUrl,
  isProgressiveVideoPlaybackUrl,
} from "@/lib/ott-catalog-playback";
import { isDesktopApp } from "@/lib/is-desktop-app";

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
  screenProtectionEnabled?: boolean;
};

/** Full-viewport dialog overrides — cancels default centered/max-h DialogContent. */
const PLAYER_DIALOG_CLASS =
  "fixed inset-0 left-0 top-0 z-50 flex h-[100dvh] max-h-[100dvh] w-screen max-w-none " +
  "translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden rounded-none border-0 " +
  "bg-black p-0 shadow-none sm:rounded-none [&>button]:hidden";

function PlayerBackBar({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="flex shrink-0 items-center gap-3 border-b border-white/10 bg-black px-4 py-3">
      <button
        type="button"
        onClick={onClose}
        className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-sm font-bold text-white hover:bg-white/25"
        aria-label="Go back"
      >
        <ArrowLeft className="h-5 w-5" />
        Back
      </button>
      <p className="min-w-0 flex-1 truncate text-sm font-medium text-white/90">{title}</p>
    </div>
  );
}

/** Full-bleed player stage — fills the window under the back bar. */
function ContainedPlayerStage({ children }: { children: ReactNode }) {
  return (
    <div className="relative min-h-0 w-full flex-1 overflow-hidden bg-black">
      {children}
    </div>
  );
}

/** Bunny Stream embed player for online OTT streaming (web / desktop). */
export function OttStreamPlayerModal({
  open,
  title,
  playbackUrl,
  onClose,
  onPlaybackStarted,
  screenProtectionEnabled = false,
}: Props) {
  const startedRef = useRef(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const desktop = isDesktopApp();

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
        <div className="relative flex h-full min-h-0 w-full flex-col bg-black">
          {/* Desktop: reserved top bar so iframe/video cannot cover Back. */}
          {desktop ? (
            <PlayerBackBar title={title} onClose={onClose} />
          ) : (
            <div className="pointer-events-none absolute inset-x-0 top-0 z-50 flex items-center gap-3 bg-gradient-to-b from-black/85 via-black/50 to-transparent px-4 py-3">
              <button
                type="button"
                onClick={onClose}
                className="pointer-events-auto inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-3 py-2 text-sm font-bold text-white hover:bg-white/25"
                aria-label="Go back"
              >
                <ArrowLeft className="h-5 w-5" />
                Back
              </button>
              <p className="pointer-events-none min-w-0 flex-1 truncate text-sm font-medium text-white/90">
                {title}
              </p>
            </div>
          )}
          {playbackUrl ? (
            loadError ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
                <AlertCircle className="h-10 w-10 text-red-400" aria-hidden />
                <p className="text-sm">{loadError}</p>
                <p className="text-xs text-white/50">
                  Try Sync to cloud in the catalog, then preview again.
                </p>
              </div>
            ) : isBunnyStreamEmbedPlaybackUrl(playbackUrl) ? (
              <ContainedPlayerStage>
                <iframe
                  key={playbackUrl}
                  title={title}
                  src={playbackUrl}
                  className="absolute inset-0 h-full w-full border-0 bg-black"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  onLoad={notifyStart}
                />
              </ContainedPlayerStage>
            ) : isProgressiveVideoPlaybackUrl(playbackUrl) ? (
              <ContainedPlayerStage>
                <video
                  key={playbackUrl}
                  src={playbackUrl}
                  className="absolute inset-0 h-full w-full bg-black object-contain"
                  controls
                  autoPlay
                  playsInline
                  onPlay={notifyStart}
                  onError={() =>
                    setLoadError(
                      "Could not play this video. Re-sync the file or check your connection.",
                    )
                  }
                />
              </ContainedPlayerStage>
            ) : (
              <div className="flex min-h-0 flex-1 items-center justify-center px-6 text-center text-sm text-white/70">
                This stream format is not supported in the desktop player. Use Sync to cloud or open
                on mobile.
              </div>
            )
          ) : (
            <div className="flex min-h-0 flex-1 items-center justify-center text-sm text-white/70">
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
