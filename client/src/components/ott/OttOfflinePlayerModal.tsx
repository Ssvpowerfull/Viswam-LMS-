import { useRef, useState, type ReactNode } from "react";
import { AlertCircle, ArrowLeft } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { isDesktopApp } from "@/lib/is-desktop-app";

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
};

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

/** Full-screen Netflix-style offline player for desktop OTT. */
export function OttOfflinePlayerModal({ open, title, playbackUrl, onClose }: Props) {
  const startedRef = useRef(false);
  const desktop = isDesktopApp();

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
        <div className="relative flex h-full min-h-0 w-full flex-col bg-black">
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
          <div className="relative flex min-h-0 flex-1 flex-col">
            {playbackUrl ? (
              <OfflineVideo playbackUrl={playbackUrl} title={title} />
            ) : (
              <div className="flex h-full items-center justify-center text-sm text-white/70">
                Video file not found on this device.
              </div>
            )}
          </div>
        </div>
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
    <ContainedPlayerStage>
      <video
        key={playbackUrl}
        controls
        autoPlay
        playsInline
        preload="auto"
        className="absolute inset-0 h-full w-full bg-black object-contain"
        onError={() =>
          setLoadError("Could not play this file. Try downloading again when online.")
        }
      >
        <source src={playbackUrl} type="video/mp4" />
      </video>
    </ContainedPlayerStage>
  );
}
