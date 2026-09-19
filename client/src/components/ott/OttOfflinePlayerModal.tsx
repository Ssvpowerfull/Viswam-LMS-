import { useRef, useState, type ReactNode } from "react";
import { AlertCircle } from "lucide-react";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { FULLSCREEN_PLAYER_DIALOG } from "@/lib/fullscreen-dialog-class";
import { PlayerChrome } from "@/components/ott/PlayerChrome";
import { useOttWatchProgress } from "@/hooks/use-ott-watch-progress";
import type { OttProgressAudience } from "@/lib/ott/watch-progress-api";
import { useDesktopScreenProtection } from "@/hooks/use-desktop-screen-protection";

type Props = {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
  /** Omit to skip watch-progress reporting (e.g. admin/super-admin previews). */
  contentId?: string | null;
  audience?: OttProgressAudience | null;
  subjectId?: string;
  /** Kept for API parity with mobile; screen protection is mobile-only (not EXE). */
  screenProtectionEnabled?: boolean;
};

const PLAYER_DIALOG_CLASS = FULLSCREEN_PLAYER_DIALOG;

function Stage({ children }: { children: ReactNode }) {
  return <div className="absolute inset-0 h-full w-full bg-black">{children}</div>;
}

/** Full-screen Netflix-style offline player for desktop OTT. */
export function OttOfflinePlayerModal({
  open,
  title,
  playbackUrl,
  onClose,
  contentId,
  audience,
  subjectId,
  screenProtectionEnabled = false,
}: Props) {
  const startedRef = useRef(false);
  // Always clear — school screen protection must not blank EXE windows.
  useDesktopScreenProtection(false);
  void screenProtectionEnabled;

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
            <OfflineVideo
              key={contentId || playbackUrl}
              playbackUrl={playbackUrl}
              title={title}
              contentId={contentId}
              audience={audience}
              subjectId={subjectId}
            />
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

function OfflineVideo({
  playbackUrl,
  title,
  contentId,
  audience,
  subjectId,
}: {
  playbackUrl: string;
  title: string;
  contentId?: string | null;
  audience?: OttProgressAudience | null;
  subjectId?: string;
}) {
  const [loadError, setLoadError] = useState<string | null>(null);
  const progress = useOttWatchProgress({ audience, contentId, title, subjectId, playbackMode: "download" });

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
        onTimeUpdate={progress.onTimeUpdate}
        onPlay={progress.onPlay}
        onPause={progress.onPause}
        onEnded={progress.onEnded}
        onError={() =>
          setLoadError("Could not play this file. Try downloading again when online.")
        }
      >
        <source src={playbackUrl} type="video/mp4" />
      </video>
    </Stage>
  );
}
