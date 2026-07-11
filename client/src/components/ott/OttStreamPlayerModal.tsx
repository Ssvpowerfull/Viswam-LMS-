import { useCallback, useRef, useState } from "react";
import { AlertCircle, Shield, X } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import {
  isBunnyStreamEmbedPlaybackUrl,
  isProgressiveVideoPlaybackUrl,
} from "@/lib/ott-catalog-playback";

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
  onPlaybackStarted?: () => void;
  screenProtectionEnabled?: boolean;
};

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
      <DialogContent className="max-w-[100vw] w-screen h-screen p-0 border-0 rounded-none bg-black [&>button]:hidden">
        <div className="relative flex h-full w-full flex-col bg-black">
          <div className="absolute top-0 left-0 right-0 z-10 flex items-center justify-between bg-gradient-to-b from-black/80 to-transparent px-4 py-3">
            <p className="truncate text-sm font-medium text-white pr-4">{title}</p>
            <button
              type="button"
              onClick={onClose}
              className="rounded-full p-2 text-white/90 hover:bg-white/10"
              aria-label="Close player"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {playbackUrl ? (
            loadError ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
                <AlertCircle className="h-10 w-10 text-red-400" aria-hidden />
                <p className="text-sm">{loadError}</p>
                <p className="text-xs text-white/50">Try Sync to cloud in the catalog, then preview again.</p>
              </div>
            ) : isBunnyStreamEmbedPlaybackUrl(playbackUrl) ? (
              <iframe
                key={playbackUrl}
                title={title}
                src={playbackUrl}
                className="h-full w-full border-0 bg-black"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                onLoad={notifyStart}
              />
            ) : isProgressiveVideoPlaybackUrl(playbackUrl) ? (
              <video
                key={playbackUrl}
                src={playbackUrl}
                className="h-full w-full bg-black object-contain"
                controls
                autoPlay
                playsInline
                onPlay={notifyStart}
                onError={() =>
                  setLoadError("Could not play this video. Re-sync the file or check your connection.")
                }
              />
            ) : (
              <div className="flex flex-1 items-center justify-center px-6 text-center text-white/70 text-sm">
                This stream format is not supported in the desktop player. Use Sync to cloud or open on
                mobile.
              </div>
            )
          ) : (
            <div className="flex flex-1 items-center justify-center text-white/70 text-sm">
              Stream unavailable.
            </div>
          )}
          {screenProtectionEnabled ? (
            <div
              className="absolute bottom-4 left-4 z-10 flex items-center gap-2 rounded-full border border-emerald-400/30 bg-black/70 px-3 py-1.5 text-xs font-semibold text-emerald-100"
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
