import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Download, ExternalLink, FileSpreadsheet, FileText, Loader2, Play, Tv } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { OttStreamPlayerModal } from "@/components/ott/OttStreamPlayerModal";
import { OttOfflinePlayerModal } from "@/components/ott/OttOfflinePlayerModal";
import { FullscreenVideoDialog } from "@/components/shared/FullscreenMediaDialogs";
import { FULLSCREEN_DOCUMENT_DIALOG } from "@/lib/fullscreen-dialog-class";
import { extractPlainSubjectName } from "@/lib/subject-names";
import type { LearningPathContentRow } from "@/lib/learning-path-groups";
import {
  getYouTubeEmbedUrl,
  isDocumentContent,
  isLearningPathVideoContent,
  isOfficeDocumentUrl,
  isOttVideoContent,
  isPdfPreviewableDocument,
  isSpreadsheetPreviewableDocument,
  contentPlaybackUrl,
  type LearningPathItem,
} from "@/lib/learning-path-content";
import { getPdfOpenInNewTabUrl } from "@/lib/api-config";
import { downloadDocumentFile } from "@/lib/download-document-file";
import { isDesktopApp } from "@/lib/is-desktop-app";
import PdfPreviewPanel from "@/components/shared/PdfPreviewPanel";
import SpreadsheetPreviewPanel from "@/components/shared/SpreadsheetPreviewPanel";
import {
  confirmAdminOttDownload,
  confirmStudentOttDownload,
  confirmTeacherOttDownload,
  fetchAdminSchoolOttQuota,
  fetchStudentOttQuota,
  fetchTeacherOttQuota,
  normalizeOttDownloadUrl,
  normalizeOttQuota,
  ottShowDownload,
  ottShowStream,
  requestAdminOttDownload,
  requestAdminOttStream,
  requestStudentOttDownload,
  requestStudentOttStream,
  requestTeacherOttDownload,
  requestTeacherOttStream,
  type SchoolOttQuota,
  type OttStreamPayload,
  viewLimitToast,
} from "@/lib/ott/quota-api";
import {
  downloadDesktopOfflineOtt,
  getDesktopOttPlaybackUrl,
  isDesktopOttAvailable,
  listDesktopOfflineOtt,
  promptOttInAppOnly,
  subscribeDesktopOttProgress,
  notifyDesktopOttOfflineChanged,
} from "@/lib/desktop-ott-offline";
import { pickDesktopCastUrls } from "@/lib/desktop-cast";
import { formatFileSize } from "@/lib/format-bytes";
import { useToast } from "@/hooks/use-toast";

// Each role has its own OTT routes; the backend rejects the wrong role with 403.
const OTT_API = {
  admin: {
    quota: fetchAdminSchoolOttQuota,
    stream: requestAdminOttStream,
    download: requestAdminOttDownload,
    confirmDownload: confirmAdminOttDownload,
  },
  teacher: {
    quota: fetchTeacherOttQuota,
    stream: requestTeacherOttStream,
    download: requestTeacherOttDownload,
    confirmDownload: confirmTeacherOttDownload,
  },
  student: {
    quota: fetchStudentOttQuota,
    stream: requestStudentOttStream,
    download: requestStudentOttDownload,
    confirmDownload: confirmStudentOttDownload,
  },
} as const;

function rowToItem(row: LearningPathContentRow): LearningPathItem {
  const subject =
    typeof row.subject === "object" && row.subject?.name
      ? { name: row.subject.name }
      : typeof row.subject === "string"
        ? { name: row.subject }
        : undefined;
  return {
    _id: row._id,
    title: row.title,
    type: row.type,
    fileUrl: row.fileUrl,
    fileUrls: row.fileUrls,
    youtubeUrl: row.youtubeUrl,
    contentChannel: row.contentChannel,
    subject,
  };
}

type Props = {
  row: LearningPathContentRow | null;
  open: boolean;
  onClose: () => void;
  ottAudience?: keyof typeof OTT_API;
};

export function LearningPathItemActionsDialog({
  row,
  open,
  onClose,
  ottAudience = "teacher",
}: Props) {
  const { toast } = useToast();
  const item = useMemo(() => (row ? rowToItem(row) : null), [row]);
  const isOtt = item ? isOttVideoContent(item) : false;
  const isVideo = item ? isLearningPathVideoContent(item) || isOtt : false;
  const isDocument = item ? isDocumentContent(item) : false;
  const isOfficeDoc = item ? isOfficeDocumentUrl(contentPlaybackUrl(item)) : false;
  const isSpreadsheetDoc = item ? isSpreadsheetPreviewableDocument(item) : false;
  const isPdfDoc = item ? isPdfPreviewableDocument(item) : false;
  const docFileUrl = item ? contentPlaybackUrl(item) : "";
  const showPlayOverlay = isVideo || isOtt;
  // Desktop EXE: Electron sends window.open to the system browser — always preview
  // PDFs/docs in-app. Spreadsheets already preview; Word/PPT still download.
  const showDocumentPreview =
    isDocument &&
    (isPdfDoc || isSpreadsheetDoc || (isDesktopApp() && !isOfficeDoc));
  const HeroIcon = isPdfDoc ? FileText : isSpreadsheetDoc ? FileSpreadsheet : isDocument ? FileText : Tv;
  const [ottBridgeReady, setOttBridgeReady] = useState(() => isDesktopOttAvailable());

  const [quota, setQuota] = useState<SchoolOttQuota | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(false);
  const [onDevice, setOnDevice] = useState(false);
  const [downloadPercent, setDownloadPercent] = useState<number | null>(null);
  const [streamBusy, setStreamBusy] = useState(false);
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [localPlayer, setLocalPlayer] = useState<{ title: string; url: string } | null>(null);
  const [offlinePlayer, setOfflinePlayer] = useState<{ title: string; url: string } | null>(null);
  const [youtubeEmbed, setYoutubeEmbed] = useState<string | null>(null);

  const contentId = row?._id ? String(row._id) : "";

  useEffect(() => {
    if (!open) {
      setOttBridgeReady(isDesktopOttAvailable());
      return;
    }
    if (isDesktopOttAvailable()) {
      setOttBridgeReady(true);
      return;
    }
    let tries = 0;
    const id = window.setInterval(() => {
      tries += 1;
      if (isDesktopOttAvailable()) {
        setOttBridgeReady(true);
        window.clearInterval(id);
      } else if (tries >= 30) {
        window.clearInterval(id);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [open]);

  const canDownloadOffline = ottBridgeReady;

  const refreshLocal = useCallback(async () => {
    if (!contentId || !canDownloadOffline) {
      setOnDevice(false);
      return;
    }
    const files = await listDesktopOfflineOtt(ottAudience);
    setOnDevice(files.some((f) => f.contentId === contentId));
  }, [contentId, canDownloadOffline, ottAudience]);

  useEffect(() => {
    if (!open || !isOtt) return;
    let cancelled = false;
    void (async () => {
      setQuotaLoading(true);
      const q = await OTT_API[ottAudience].quota();
      if (!cancelled) {
        setQuota(normalizeOttQuota(q));
        setQuotaLoading(false);
      }
      await refreshLocal();
    })();
    return () => {
      cancelled = true;
    };
  }, [open, isOtt, refreshLocal, ottAudience]);

  useEffect(() => {
    if (!open || !canDownloadOffline || !contentId) return;
    return subscribeDesktopOttProgress(({ contentId: id, percent }) => {
      if (id === contentId) setDownloadPercent(percent);
    });
  }, [open, canDownloadOffline, contentId]);

  useEffect(() => {
    if (!open) {
      setDownloadPercent(null);
      setStreamBusy(false);
      setYoutubeEmbed(null);
      setStreaming(null);
      setLocalPlayer(null);
      setOfflinePlayer(null);
      setQuota(null);
      setQuotaLoading(false);
    }
  }, [open]);

  const showDownload = canDownloadOffline && ottShowDownload(quota);
  const showStream = ottShowStream(quota);
  const downloading = downloadPercent !== null;
  const offlineReady = onDevice && !downloading;

  const subjectLabel =
    typeof row?.subject === "object" && row.subject?.name
      ? extractPlainSubjectName(row.subject.name)
      : typeof row?.subject === "string"
        ? extractPlainSubjectName(row.subject)
        : "";

  // Hide the actions card while a player is open so it does not sit beside the video.
  const playerOpen = !!streaming || !!localPlayer || !!offlinePlayer || !!youtubeEmbed;
  // Radix fires onOpenChange(false) when we hide the actions dialog for the player.
  // A stale playerOpen=false closure would call onClose() and unmount the player (row→null).
  const playerOpenRef = useRef(playerOpen);
  playerOpenRef.current = playerOpen;

  const startStream = async () => {
    if (!row || !contentId || !showStream) return;
    if (onDevice) {
      toast({
        title: "Already downloaded",
        description: 'This video is saved on this device. Tap "Play offline" to watch.',
      });
      return;
    }
    setStreamBusy(true);
    try {
      const res = await OTT_API[ottAudience].stream(contentId);
      if (!res.ok || !res.data?.playbackUrl) {
        toast({
          ...viewLimitToast(res.code, res.message),
          variant: "destructive",
        });
        return;
      }
      playerOpenRef.current = true;
      setStreaming({
        ...res.data,
        title: res.data.title || row.title || "Video",
      });
    } catch (err) {
      toast({
        title: "Stream failed",
        description: err instanceof Error ? err.message : "Try again on Wi‑Fi",
        variant: "destructive",
      });
    } finally {
      setStreamBusy(false);
    }
  };

  const startDownload = async () => {
    if (!row || !contentId || downloadPercent !== null) return;
    if (!canDownloadOffline) {
      promptOttInAppOnly(toast);
      return;
    }
    if (!showDownload) {
      toast({
        title: "Downloads disabled",
        description: "Contact your administrator to enable downloads.",
        variant: "destructive",
      });
      return;
    }
    if (quota?.canDownloadMore === false && !onDevice) {
      toast({
        title: "Quota reached",
        description: `Monthly limit of ${quota.schoolMonthlyDownloadGB} GB used.`,
        variant: "destructive",
      });
      return;
    }

    setDownloadPercent(0);
    try {
      const req = await OTT_API[ottAudience].download(contentId);
      if (!req.ok || !req.data?.downloadUrl) {
        toast({
          title: "Cannot save video",
          description: req.message || "Download URL unavailable",
          variant: "destructive",
        });
        return;
      }

      const bytes = req.data.bytes || 0;
      const href = normalizeOttDownloadUrl(req.data.downloadUrl);
      await downloadDesktopOfflineOtt(contentId, href, row.title || "Video", ottAudience, {
        classNumber: row.classNumber,
        subjectName: subjectLabel,
        productCode: row.productCode,
      });

      if (!req.data.alreadyDownloaded) {
        const confirm = await OTT_API[ottAudience].confirmDownload(contentId, bytes);
        if (confirm.quota && ottAudience !== "admin") setQuota(confirm.quota);
      }

      await refreshLocal();
      notifyDesktopOttOfflineChanged(ottAudience);
      toast({
        title: "Saved on device",
        description: "Open the Downloads tab to play offline anytime.",
      });
    } catch (err) {
      toast({
        title: "Download failed",
        description: err instanceof Error ? err.message : "Try again on Wi‑Fi",
        variant: "destructive",
      });
    } finally {
      setDownloadPercent(null);
    }
  };

  const playOffline = async () => {
    if (!row || !contentId) return;
    const url = await getDesktopOttPlaybackUrl(contentId, ottAudience);
    if (!url) {
      toast({
        title: "File not found",
        description: "Download again when you are online.",
        variant: "destructive",
      });
      await refreshLocal();
      return;
    }
    // Use the offline player (same as Downloads tab) — stream modal rejects /ott/play URLs.
    playerOpenRef.current = true;
    setOfflinePlayer({ title: row.title || "Video", url });
  };

  const watchYoutubeOrFile = () => {
    if (!item) return;
    const playback = contentPlaybackUrl(item);
    const embed = getYouTubeEmbedUrl(playback);
    if (embed) {
      // Mark player open before state commit so a synchronous Dialog onOpenChange
      // cannot treat this as a user dismiss of the actions sheet.
      playerOpenRef.current = true;
      setYoutubeEmbed(embed);
      return;
    }
    // Never hand a YouTube URL to the OTT stream player — it cannot play embeds.
    if (/youtube\.com|youtu\.be/i.test(playback)) {
      toast({
        title: "Cannot play YouTube video",
        description: "This YouTube link could not be opened. Ask admin to re-save the video URL.",
        variant: "destructive",
      });
      return;
    }
    if (playback) {
      playerOpenRef.current = true;
      setLocalPlayer({ title: row?.title || "Video", url: playback });
      return;
    }
    toast({
      title: "No playback URL",
      description: "This item cannot be played yet.",
      variant: "destructive",
    });
  };

  const openDocument = () => {
    const fileUrl = item ? contentPlaybackUrl(item) : "";
    if (!fileUrl) {
      toast({
        title: "No file",
        description: "This item has no file attached yet.",
        variant: "destructive",
      });
      return;
    }
    const title = row?.title || "Document";
    // Desktop: never window.open — Electron opens those URLs in the system browser.
    if (isDesktopApp() || isOfficeDoc) {
      void downloadDocumentFile(fileUrl, title).then((res) => {
        if (!res.ok && !res.cancelled) {
          toast({
            title: "Cannot open",
            description: res.message || "Could not save this file.",
            variant: "destructive",
          });
        }
      });
      return;
    }
    const url = getPdfOpenInNewTabUrl(fileUrl, title);
    if (!url) {
      toast({
        title: "Cannot open",
        description: "This file has no valid URL.",
        variant: "destructive",
      });
      return;
    }
    window.open(url, "_blank", "noopener,noreferrer");
  };

  if (!row || !item) return null;

  return (
    <>
      <Dialog
        open={open && !playerOpen}
        onOpenChange={(o) => {
          // Ignore dismiss while swapping to the player; Back restores this dialog.
          // Use a ref — Radix may call this with a stale render's playerOpen=false.
          if (!o && !playerOpenRef.current) onClose();
        }}
      >
        <DialogContent
          className={
            showDocumentPreview
              ? FULLSCREEN_DOCUMENT_DIALOG
              : "media-preview-light max-w-md gap-0 overflow-hidden p-0"
          }
        >
          {showDocumentPreview ? (
            <div className="flex min-h-0 flex-1 flex-col overflow-hidden px-4 pb-4 pt-5 sm:px-6">
              <DialogHeader className="shrink-0">
                <DialogTitle className="pr-8 text-left text-lg leading-snug">
                  {row.title || "Untitled"}
                </DialogTitle>
              </DialogHeader>
              <p className="mb-3 shrink-0 text-sm text-slate-500">
                {[subjectLabel, row.classNumber ? `Class ${row.classNumber}` : "", row.productCode]
                  .filter(Boolean)
                  .join(" · ")}
              </p>
              <div className="min-h-0 flex-1 overflow-hidden">
                {isPdfDoc && docFileUrl ? (
                  <PdfPreviewPanel fileUrl={docFileUrl} title={row.title} className="h-full min-h-0" />
                ) : isSpreadsheetDoc && docFileUrl ? (
                  <SpreadsheetPreviewPanel
                    fileUrl={docFileUrl}
                    title={row.title}
                    className="h-full min-h-0"
                  />
                ) : docFileUrl ? (
                  <PdfPreviewPanel fileUrl={docFileUrl} title={row.title} className="h-full min-h-0" />
                ) : null}
              </div>
              <div className="mt-3 flex flex-wrap gap-2 shrink-0">
                {row.classNumber ? <Badge>Class {row.classNumber}</Badge> : null}
                {subjectLabel ? <Badge variant="outline">{subjectLabel}</Badge> : null}
                {row.productCode ? <Badge variant="secondary">{row.productCode}</Badge> : null}
              </div>
            </div>
          ) : (
            <>
          <div className="relative aspect-video bg-gradient-to-br from-[#1A3557] to-[#0B1F3A]">
            <div className="flex h-full w-full items-center justify-center">
              <HeroIcon className="h-12 w-12 text-white/40" />
            </div>
            {showPlayOverlay ? (
              <div className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/35 bg-black/55">
                <Play className="h-5 w-5 fill-white text-white" />
              </div>
            ) : null}
          </div>

          <div className="space-y-4 p-5">
            <DialogHeader>
              <DialogTitle className="pr-6 text-left text-lg leading-snug">
                {row.title || "Untitled"}
              </DialogTitle>
            </DialogHeader>

            <p className="text-sm text-slate-500">
              {[subjectLabel, row.classNumber ? `Class ${row.classNumber}` : "", row.productCode]
                .filter(Boolean)
                .join(" · ")}
            </p>

            {isOtt ? (
              quotaLoading ? (
                <div className="flex justify-center py-4">
                  <Loader2 className="h-6 w-6 animate-spin text-emerald-600" />
                </div>
              ) : (
              <div className="flex flex-col gap-2">
                {offlineReady ? (
                  <Button
                    type="button"
                    className="w-full bg-emerald-700 hover:bg-emerald-800"
                    onClick={() => void playOffline()}
                  >
                    <Play className="mr-2 h-4 w-4" />
                    Play offline
                  </Button>
                ) : null}
                {showStream && !offlineReady ? (
                  <Button
                    type="button"
                    className="w-full bg-sky-600 hover:bg-sky-700"
                    disabled={streamBusy || downloading}
                    onClick={() => void startStream()}
                  >
                    {streamBusy ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <Play className="mr-2 h-4 w-4" />
                    )}
                    Watch now
                  </Button>
                ) : null}
                {showDownload && !offlineReady ? (
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full border-[var(--m-primary)] text-[var(--m-primary)] hover:bg-[var(--m-accent-muted)]"
                    disabled={downloading || streamBusy}
                    onClick={() => void startDownload()}
                  >
                    {downloading ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Downloading{downloadPercent > 0 ? ` · ${downloadPercent}%` : "…"}
                      </>
                    ) : (
                      <>
                        <Download className="mr-2 h-4 w-4" />
                        Download
                      </>
                    )}
                  </Button>
                ) : null}
                {!showStream && !showDownload && !offlineReady ? (
                  <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                    Online viewing and downloads are not enabled for your school.
                  </p>
                ) : null}
                {downloading && downloadPercent > 0 ? (
                  <Progress value={downloadPercent} className="h-2" />
                ) : null}
                {showDownload && quota?.schoolMonthlyDownloadGB ? (
                  <p className="text-xs text-slate-500">
                    Monthly quota: {formatFileSize(quota.schoolBytesUsed || 0)} /{" "}
                    {quota.schoolMonthlyDownloadGB} GB
                  </p>
                ) : null}
              </div>
              )
            ) : isVideo ? (
              <Button
                type="button"
                className="w-full bg-sky-600 hover:bg-sky-700"
                onClick={watchYoutubeOrFile}
              >
                <Play className="mr-2 h-4 w-4" />
                Watch now
              </Button>
            ) : isDocument ? (
              <Button
                type="button"
                className="w-full bg-emerald-700 hover:bg-emerald-800"
                onClick={openDocument}
              >
                {isOfficeDoc ? (
                  <Download className="mr-2 h-4 w-4" />
                ) : (
                  <ExternalLink className="mr-2 h-4 w-4" />
                )}
                {isOfficeDoc ? "Download file" : isPdfDoc ? "Open PDF" : "Open file"}
              </Button>
            ) : (
              <p className="text-sm text-slate-500">Open this item from your learning path materials.</p>
            )}

            <div className="flex flex-wrap gap-2">
              {row.classNumber ? <Badge>Class {row.classNumber}</Badge> : null}
              {subjectLabel ? <Badge variant="outline">{subjectLabel}</Badge> : null}
              {row.productCode ? <Badge variant="secondary">{row.productCode}</Badge> : null}
            </div>
          </div>
          </>
          )}
        </DialogContent>
      </Dialog>

      <OttStreamPlayerModal
        open={!!streaming}
        title={streaming?.title || row.title || "Video"}
        playbackUrl={streaming?.playbackUrl || null}
        contentId={streaming ? streaming.contentId || contentId : null}
        audience={ottAudience}
        castUrls={pickDesktopCastUrls(streaming)}
        screenProtectionEnabled={quota?.screenProtectionEnabled !== false}
        onClose={() => setStreaming(null)}
      />

      <OttStreamPlayerModal
        open={!!localPlayer}
        title={localPlayer?.title || "Video"}
        playbackUrl={localPlayer?.url || null}
        contentId={localPlayer ? contentId : null}
        audience={ottAudience}
        screenProtectionEnabled={quota?.screenProtectionEnabled !== false}
        onClose={() => setLocalPlayer(null)}
      />

      <OttOfflinePlayerModal
        open={!!offlinePlayer}
        title={offlinePlayer?.title || "Video"}
        playbackUrl={offlinePlayer?.url || null}
        contentId={offlinePlayer ? contentId : null}
        audience={ottAudience}
        screenProtectionEnabled={quota?.screenProtectionEnabled !== false}
        onClose={() => setOfflinePlayer(null)}
      />

      <FullscreenVideoDialog
        open={!!youtubeEmbed}
        title={row.title || "Video"}
        playbackUrl={youtubeEmbed}
        externalWatchUrl={contentPlaybackUrl(item) || null}
        onClose={() => setYoutubeEmbed(null)}
      />
    </>
  );
}
