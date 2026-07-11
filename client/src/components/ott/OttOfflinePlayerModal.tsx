import { useRef, useState } from "react";
import { AlertCircle, X } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
};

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
            <OfflineVideo playbackUrl={playbackUrl} title={title} />
          ) : (
            <div className="flex flex-1 items-center justify-center text-white/70 text-sm">
              Video file not found on this device.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function OfflineVideo({ playbackUrl, title }: { playbackUrl: string; title: string }) {
  const [loadError, setLoadError] = useState<string | null>(null);

  return (
    <>
      {!loadError ? (
        <video
          key={playbackUrl}
          controls
          autoPlay
          playsInline
          preload="auto"
          className="h-full w-full object-contain bg-black"
          onError={() =>
            setLoadError("Could not play this file. Try downloading again when online.")
          }
        >
          <source src={playbackUrl} type="video/mp4" />
        </video>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center text-white/80">
          <AlertCircle className="h-10 w-10 text-red-400" aria-hidden />
          <p className="text-sm">{loadError}</p>
          <p className="text-xs text-white/50">{title}</p>
        </div>
      )}
    </>
  );
}
