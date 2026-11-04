import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import PdfPreviewPanel from "@/components/shared/PdfPreviewPanel";
import SpreadsheetPreviewPanel from "@/components/shared/SpreadsheetPreviewPanel";
import { PlayerChrome } from "@/components/ott/PlayerChrome";
import {
  FULLSCREEN_DOCUMENT_DIALOG,
  FULLSCREEN_PLAYER_DIALOG,
} from "@/lib/fullscreen-dialog-class";
import {
  noteModuleUsagePlayback,
  useModuleUsageIframePlayback,
} from "@/hooks/use-module-usage-tracker";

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

function youtubeEmbedSrc(playbackUrl: string): string {
  if (playbackUrl.includes("?")) {
    return playbackUrl.includes("rel=") ? playbackUrl : `${playbackUrl}&rel=0`;
  }
  return `${playbackUrl}?rel=0`;
}

export function FullscreenVideoDialog({
  open,
  title,
  playbackUrl,
  externalWatchUrl,
  onClose,
}: {
  open: boolean;
  title: string;
  playbackUrl: string | null;
  /** Original YouTube watch/share URL — shown as fallback (opens system browser in the exe). */
  externalWatchUrl?: string | null;
  onClose: () => void;
}) {
  const isYoutube =
    !!playbackUrl &&
    (playbackUrl.includes("youtube.com/embed") ||
      playbackUrl.includes("youtube-nocookie.com/embed"));

  useModuleUsageIframePlayback(Boolean(open && isYoutube && playbackUrl));

  // Match super-admin Paths preview: mid-size dialog + aspect-video iframe (reliable in exe).
  if (isYoutube) {
    const watchHref =
      String(externalWatchUrl || "").trim() ||
      String(playbackUrl || "").replace("/embed/", "/watch?v=");
    return (
      <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
        <DialogContent className="media-preview-light max-w-3xl gap-0 overflow-hidden p-0 sm:rounded-xl">
          <div className="space-y-3 p-4 sm:p-5">
            <DialogHeader>
              <DialogTitle className="pr-8 text-left text-lg leading-snug">
                {title || "Video"}
              </DialogTitle>
            </DialogHeader>
            {playbackUrl ? (
              <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-black">
                <iframe
                  title={title || "Video"}
                  src={youtubeEmbedSrc(playbackUrl).replace("youtube.com/embed", "youtube-nocookie.com/embed")}
                  className="absolute inset-0 h-full w-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
                  allowFullScreen
                  referrerPolicy="strict-origin-when-cross-origin"
                />
              </div>
            ) : (
              <p className="py-8 text-center text-sm text-slate-500">Video unavailable.</p>
            )}
            {watchHref ? (
              <a
                href={watchHref}
                target="_blank"
                rel="noreferrer"
                className="inline-flex text-sm font-semibold text-[#047857] underline-offset-2 hover:underline"
              >
                Open on YouTube
              </a>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className={FULLSCREEN_PLAYER_DIALOG}>
        <PlayerChrome title={title || "Video"} onClose={onClose}>
          {playbackUrl ? (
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
              onPlay={() => noteModuleUsagePlayback(true)}
              onPause={() => noteModuleUsagePlayback(false)}
              onEnded={() => noteModuleUsagePlayback(false)}
            />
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
