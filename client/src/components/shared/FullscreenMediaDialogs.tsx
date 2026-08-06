import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import PdfPreviewPanel from "@/components/shared/PdfPreviewPanel";
import SpreadsheetPreviewPanel from "@/components/shared/SpreadsheetPreviewPanel";
import { PlayerChrome } from "@/components/ott/PlayerChrome";
import {
  FULLSCREEN_DOCUMENT_DIALOG,
  FULLSCREEN_PLAYER_DIALOG,
} from "@/lib/fullscreen-dialog-class";

type DocumentKind = "pdf" | "spreadsheet";

export function FullscreenDocumentDialog({
  open,
  title,
  subtitle,
  fileUrl,
  kind,
  onClose,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  fileUrl: string | null;
  kind: DocumentKind | null;
  onClose: () => void;
}) {
  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={FULLSCREEN_DOCUMENT_DIALOG}>
        <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-4 pt-5 sm:px-6">
          <DialogHeader className="shrink-0">
            <DialogTitle className="pr-8 text-left text-lg leading-snug">
              {title || "Document"}
            </DialogTitle>
          </DialogHeader>
          {subtitle ? (
            <p className="mb-3 shrink-0 text-sm text-slate-500">{subtitle}</p>
          ) : (
            <div className="mb-3" />
          )}
          <div className="min-h-0 flex-1 overflow-hidden">
            {fileUrl && kind === "pdf" ? (
              <PdfPreviewPanel fileUrl={fileUrl} title={title} className="h-full min-h-0" />
            ) : fileUrl && kind === "spreadsheet" ? (
              <SpreadsheetPreviewPanel
                fileUrl={fileUrl}
                title={title}
                className="h-full min-h-0"
              />
            ) : null}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function FullscreenVideoDialog({
  open,
  title,
  playbackUrl,
  onClose,
}: {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  onClose: () => void;
}) {
  const isYoutube = !!playbackUrl?.includes("youtube.com/embed");

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={FULLSCREEN_PLAYER_DIALOG}>
        <PlayerChrome title={title || "Video"} onClose={onClose}>
          {playbackUrl ? (
            isYoutube ? (
              <iframe
                title={title || "Video"}
                src={playbackUrl.includes("?") ? `${playbackUrl}&rel=0` : `${playbackUrl}?rel=0`}
                className="absolute inset-0 h-full w-full border-0"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                allowFullScreen
                referrerPolicy="strict-origin-when-cross-origin"
              />
            ) : (
              <video
                key={playbackUrl}
                src={playbackUrl}
                className="absolute inset-0 h-full w-full bg-black object-contain"
                controls
                controlsList="nodownload noplaybackrate"
                disablePictureInPicture
                autoPlay
                playsInline
                onContextMenu={(e) => e.preventDefault()}
              />
            )
          ) : (
            <div className="flex h-full items-center justify-center text-sm text-white/70">
              Video unavailable.
            </div>
          )}
        </PlayerChrome>
      </DialogContent>
    </Dialog>
  );
}
