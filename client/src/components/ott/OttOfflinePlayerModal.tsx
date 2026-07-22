import { useRef, useState, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FULLSCREEN_PLAYER_DIALOG } from "@/lib/fullscreen-dialog-class";
import { PlayerChrome } from "@/components/ott/PlayerChrome";

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
};

const PLAYER_DIALOG_CLASS = FULLSCREEN_PLAYER_DIALOG;

function Stage({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 h-full w-full bg-black">{children}</div>;
}

/** Full-screen Netflix-style offline player for desktop OTT. */
export function OttOfflinePlayerModal({ open, title, playbackUrl, onClose }: Props) {
  const startedRef = useRef(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        if (!v) {
          startedRef.current = false;
          onClose();
        }
      }}
    >
      <DialogContent className={PLAYER_DIALOG_CLASS}>
        <PlayerChrome title={title} onClose={onClose}>
          {playbackUrl ? (
            <OfflineVideo playbackUrl={playbackUrl} title={title} />
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-white/70">
              Video file not found on this device.
            </div>
          )}
        </PlayerChrome>
      </DialogContent>
    </Dialog>
  );
}

function OfflineVideo({ playbackUrl, title }: { playbackUrl: string; title: string }) {
  const [loadError, setLoadError] = useState<string | null>(null);

  if (loadError) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
        <AlertCircle className="h-10 w-10 text-red-400" aria-hidden />
        <p className="text-sm">{loadError}</p>
        <p className="text-xs text-white/50">{title}</p>
      </div>
    );
  }

  return (
    <Stage>
      <video
        key={playbackUrl}
        controls
        controlsList="nodownload noplaybackrate"
        disablePictureInPicture
        autoPlay
        playsInline
        preload="auto"
        className="absolute inset-0 h-full w-full bg-black object-contain"
        onContextMenu={(e) => e.preventDefault()}
        onError={() =>
          setLoadError("Could not play this file. Try downloading again when online.")
        }
      >
        <source src={playbackUrl} type="video/mp4" />
      </video>
    </Stage>
  );
}
