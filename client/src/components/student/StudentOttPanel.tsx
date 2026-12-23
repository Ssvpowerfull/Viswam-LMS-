import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  HardDrive,
  Loader2,
  Play,
  Search,
  Tv,
  CheckCircle2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { OttMonthlyQuotaCard } from "@/components/ott/OttMonthlyQuotaCard";
import { OttUsagePanel } from "@/components/ott/OttUsagePanel";
import { OttOfflinePlayerModal } from "@/components/ott/OttOfflinePlayerModal";
import { OttStreamPlayerModal } from "@/components/ott/OttStreamPlayerModal";
import { pickDesktopCastUrls } from "@/lib/desktop-cast";
import { resolveAllowCasting } from "@/lib/ott-cast-policy";
import { OttActiveDownloadsBanner } from "@/components/ott/OttActiveDownloadsBanner";
import { formatFileSize } from "@/lib/format-bytes";
import {
  sortVideosByChapter,
  videoCatalogChapterLabel,
  videoCatalogShowsChapterHeader,
} from "@/lib/catalog-order";
import { API_BASE_URL } from "@/lib/api-config";
import {
  confirmStudentOttDownload,
  confirmStudentOttStreamStart,
  fetchStudentOttCatalog,
  fetchStudentOttDownloads,
  fetchStudentOttQuota,
  isOttStreamLimitReached,
  requestStudentOttDownload,
  requestStudentOttStream,
  resolveOttMode,
  viewLimitToast,
  type OttStreamConfirmResult,
  type OttStreamPayload,
  type SchoolOttQuota,
  type TeacherOttVideo,
} from "@/lib/ott/quota-api";
import {
  downloadDesktopOfflineOtt,
  cancelDesktopOttDownload,
  getDesktopOttPlaybackUrl,
  getDesktopOttStorageStats,
  listDesktopOfflineOtt,
  refreshDesktopOfflineOtt,
  subscribeDesktopOttProgress,
  type DesktopOfflineOttFile,
} from "@/lib/desktop-ott-offline";
import { useToast } from "@/hooks/use-toast";

function resolveDownloadHref(url: string): string {
  if (!url) return "";
  if (url.startsWith("http://") || url.startsWith("https://")) return url;
  if (url.startsWith("//")) return `https:${url}`;
  const base =
    API_BASE_URL ||
    (typeof window !== "undefined" ? window.location.origin.replace(/\/$/, "") : "") ||
    "";
  return url.startsWith("/") ? `${base}${url}` : `${base}/${url}`;
}

/** Student Viswam OTT — desktop EXE parity with mobile OttNativeApp (browse, stream, offline). */
export function StudentOttPanel() {
  const { toast } = useToast();
  const [loading, setLoading] = useState(true);
  const [quota, setQuota] = useState<SchoolOttQuota | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [videos, setVideos] = useState<TeacherOttVideo[]>([]);
  const [downloads, setDownloads] = useState<{ contentId: string }[]>([]);
  const [localFiles, setLocalFiles] = useState<DesktopOfflineOttFile[]>([]);
  const [search, setSearch] = useState("");
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [player, setPlayer] = useState<{ title: string; url: string; contentId: string } | null>(
    null,
  );
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [streamBusyId, setStreamBusyId] = useState<string | null>(null);
  const [appStorage, setAppStorage] = useState({ count: 0, bytes: 0 });
  const [usageRefreshKey, setUsageRefreshKey] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);

  const ottMode = resolveOttMode(quota);
  const showDownload = ottMode === "download" || ottMode === "hybrid";
  const showStream =
    (ottMode === "stream" || ottMode === "hybrid") && quota?.streamingEnabled !== false;

  const refreshAppStorage = useCallback(async () => {
    const [local, stats] = await Promise.all([
      refreshDesktopOfflineOtt("student"),
      getDesktopOttStorageStats("student"),
    ]);
    setLocalFiles(local);
    setAppStorage(stats);
  }, []);

  const downloadedIds = useMemo(
    () => new Set(downloads.map((d) => String(d.contentId))),
    [downloads],
  );

  const localIds = useMemo(
    () => new Set(localFiles.map((f) => String(f.contentId))),
    [localFiles],
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    setQuotaLoading(true);
    setLoadError(null);
    try {
      const [q, catalog, saved, local] = await Promise.all([
        fetchStudentOttQuota(),
        fetchStudentOttCatalog(),
        fetchStudentOttDownloads(),
        listDesktopOfflineOtt("student").catch(() => [] as DesktopOfflineOttFile[]),
      ]);
      setQuota(q);
      setVideos(catalog);
      setDownloads(saved);
      setLocalFiles(local);
      const stats = await getDesktopOttStorageStats("student").catch(() => ({
        count: local.length,
        bytes: local.reduce((sum, f) => sum + (f.bytes || 0), 0),
      }));
      setAppStorage(stats);
    } catch (err) {
      setLoadError(err instanceof Error ? err.message : "Could not load OTT library");
    } finally {
      setQuotaLoading(false);
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    return subscribeDesktopOttProgress(({ contentId, percent }) => {
      setDownloadProgress((prev) => ({ ...prev, [contentId]: percent }));
    });
  }, []);

  const activeDownloads = useMemo(() => {
    return Object.entries(downloadProgress).map(([id, percent]) => {
      const video = videos.find((v) => String(v._id) === id);
      return { id, title: video?.title || "Video", percent };
    });
  }, [downloadProgress, videos]);

  const cancelActiveDownload = useCallback((contentId: string) => {
    void cancelDesktopOttDownload(contentId, "student");
    setDownloadProgress((prev) => {
      const next = { ...prev };
      delete next[contentId];
      return next;
    });
  }, []);

  const filteredBrowse = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = !term
      ? videos
      : videos.filter(
          (v) =>
            v.title?.toLowerCase().includes(term) ||
            v.chapter?.toLowerCase().includes(term) ||
            v.subjectName?.toLowerCase().includes(term) ||
            String(v.classNumber || "").includes(term),
        );
    return sortVideosByChapter(rows);
  }, [videos, search]);

  const playLocal = useCallback(
    async (contentId: string, title: string) => {
      const url = await getDesktopOttPlaybackUrl(contentId, "student");
      if (!url) {
        toast({
          title: "File not found on this device",
          description: 'Tap "Save & watch" to store the video in this app.',
          variant: "destructive",
        });
        return;
      }
      setPlayer({ title, url, contentId });
    },
    [toast],
  );

  const saveVideoToApp = useCallback(
    async (video: TeacherOttVideo, autoPlay = true) => {
      const id = video._id;
      if (downloadProgress[id] !== undefined) return false;

      setDownloadProgress((prev) => ({ ...prev, [id]: 0 }));
      try {
        const req = await requestStudentOttDownload(video._id);
        if (!req.ok || !req.data?.downloadUrl) {
          toast({
            title: "Cannot save video",
            description: req.message || "Download URL unavailable",
            variant: "destructive",
          });
          return false;
        }

        const bytes = req.data.bytes || video.size || 0;
        const href = resolveDownloadHref(req.data.downloadUrl);
        await downloadDesktopOfflineOtt(
          video._id,
          href,
          video.title || "Video",
          "student",
          {
            classNumber: video.classNumber,
            subjectName: video.subjectName,
            productCode: video.productCode,
          },
        );

        if (!req.data.alreadyDownloaded) {
          const confirm = await confirmStudentOttDownload(video._id, bytes);
          if (confirm.quota) setQuota(confirm.quota);
        }

        await refreshAppStorage();
        const saved = await fetchStudentOttDownloads();
        setDownloads(saved);
        const q = await fetchStudentOttQuota();
        setQuota(q);

        if (autoPlay) {
          await playLocal(video._id, video.title || "Video");
        }
        toast({
          title: "Saved in app",
          description: `${formatFileSize(bytes)} stored on this device. Use Play offline anytime.`,
        });
        return true;
      } catch (err) {
        toast({
          title: "Save failed",
          description: err instanceof Error ? err.message : "Try again on Wi‑Fi",
          variant: "destructive",
        });
        return false;
      } finally {
        setDownloadProgress((prev) => {
          const next = { ...prev };
          delete next[id];
          return next;
        });
      }
    },
    [downloadProgress, playLocal, refreshAppStorage, toast],
  );

  const applyStreamConfirm = useCallback((contentId: string, result: OttStreamConfirmResult | null) => {
    if (!result) return;
    setVideos((prev) =>
      prev.map((v) =>
        String(v._id) === String(contentId)
          ? {
              ...v,
              viewsUsed: result.totalViews,
              maxViews: result.maxViews,
              viewsRemaining: result.viewsRemaining,
            }
          : v,
      ),
    );
    setUsageRefreshKey((k) => k + 1);
  }, []);

  const startStream = useCallback(
    async (video: TeacherOttVideo) => {
      if (!showStream) return;
      if (localIds.has(video._id)) {
        toast({
          title: "Already downloaded",
          description: 'This video is saved on this device. Tap "Play offline" to watch.',
        });
        return;
      }
      setStreamBusyId(video._id);
      try {
        if (isOttStreamLimitReached(video)) {
          toast({
            ...viewLimitToast("VIEW_LIMIT_REACHED"),
            variant: "destructive",
          });
          return;
        }
        const res = await requestStudentOttStream(video._id);
        if (!res.ok || !res.data?.playbackUrl) {
          toast({
            ...viewLimitToast(res.code, res.message),
            variant: "destructive",
          });
          return;
        }
        setStreaming({
          ...res.data,
          title: res.data.title || video.title || "Video",
        });
      } catch (err) {
        toast({
          title: "Stream failed",
          description: err instanceof Error ? err.message : "Try again on Wi‑Fi",
          variant: "destructive",
        });
      } finally {
        setStreamBusyId(null);
      }
    },
    [localIds, showStream, toast],
  );

  const handleVideoDownload = async (video: TeacherOttVideo) => {
    if (quota?.downloadsEnabled === false) {
      toast({
        title: "Downloads disabled",
        description: "Contact your school admin to enable OTT downloads.",
        variant: "destructive",
      });
      return;
    }
    if (quota && quota.canDownloadMore === false && !downloadedIds.has(video._id)) {
      toast({
        title: "Quota exceeded",
        description: `Your monthly limit of ${quota.schoolMonthlyDownloadGB} GB is used. Try again next month.`,
        variant: "destructive",
      });
      return;
    }

    if (localIds.has(video._id)) {
      await playLocal(video._id, video.title || "Video");
      return;
    }
    await saveVideoToApp(video, true);
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-600">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        Loading Viswam OTT…
      </div>
    );
  }

  if (loadError) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <Tv className="mx-auto mb-4 h-10 w-10 text-slate-400" />
        <h2 className="text-lg font-bold text-slate-800">OTT could not load</h2>
        <p className="mt-2 text-sm text-slate-600">{loadError}</p>
        <Button type="button" className="mt-6" onClick={() => void loadAll()}>
          Try again
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-4 p-4 md:p-6 max-w-6xl mx-auto">
      <div className="rounded-xl border border-slate-200 bg-gradient-to-br from-[#0f172a] to-[#1A3557] p-5 text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10">
              <Tv className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Viswam OTT</h2>
              <p className="text-sm text-white/80 max-w-xl">
                {showStream && showDownload
                  ? "Watch online or save for offline on this device — same as the mobile app."
                  : showStream
                    ? "Stream lessons online. View limits apply per video."
                    : "Save videos for offline viewing. Monthly quota applies once per video."}
              </p>
            </div>
          </div>
          <Badge className="bg-emerald-500/20 text-emerald-100 border-emerald-400/40">
            Desktop · offline library
          </Badge>
        </div>
      </div>

      <OttMonthlyQuotaCard quota={quota} loading={quotaLoading} variant="teacher" />
      <OttUsagePanel audience="student" refreshKey={usageRefreshKey} />

      <div className="ott-storage rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <HardDrive className="ott-storage__icon h-5 w-5" />
          <div>
            <p className="ott-storage__title font-semibold">Offline library (this device)</p>
            <p className="ott-storage__muted text-sm">
              {appStorage.count} video{appStorage.count === 1 ? "" : "s"} available offline on
              this PC · your GB quota above is tracked on your account, not this device
            </p>
          </div>
        </div>
        <Badge className="ott-storage__badge">{appStorage.count} in library</Badge>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="default" className="bg-[#1A3557]">
          Browse
        </Button>
      </div>

      <div className="relative max-w-md">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <Input
          placeholder="Search catalog…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9 rounded-xl"
        />
      </div>

      {activeDownloads.length > 0 ? (
        <OttActiveDownloadsBanner items={activeDownloads} onCancel={cancelActiveDownload} />
      ) : null}

      {filteredBrowse.length === 0 ? (
        <div className="ott-panel rounded-xl border p-12 text-center">
          <Tv className="ott-panel__muted mx-auto mb-4 h-12 w-12" />
          <h3 className="ott-panel__title text-lg font-semibold">No OTT videos in your library</h3>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBrowse.map((video, index) => {
            const onDevice = localIds.has(video._id);
            const onServer = downloadedIds.has(video._id);
            const size = Number(video.size) || 0;
            const busy = downloadProgress[video._id] !== undefined;
            const streamBusy = streamBusyId === video._id;
            const progress = downloadProgress[video._id];
            const blocked =
              quota?.downloadsEnabled === false ||
              (quota?.canDownloadMore === false && !onServer);

            return (
              <Fragment key={video._id}>
              {videoCatalogShowsChapterHeader(filteredBrowse, index) ? (
                <h3 className="col-span-full pt-2 text-sm font-bold uppercase tracking-wide text-amber-800">
                  {videoCatalogChapterLabel(video.chapter)}
                </h3>
              ) : null}
              <div
                className="ott-panel rounded-xl border overflow-hidden shadow-sm flex flex-col"
              >
                <div className="aspect-video bg-gradient-to-br from-[#1A3557] to-emerald-800 flex items-center justify-center relative">
                  <Tv className="h-10 w-10 text-white/40" />
                  {onDevice ? (
                    <CheckCircle2 className="absolute top-2 right-2 h-5 w-5 text-emerald-300" />
                  ) : onServer ? (
                    <Badge className="absolute top-2 right-2 bg-amber-500/90 text-white text-[10px]">
                      Quota used
                    </Badge>
                  ) : null}
                </div>
                <div className="p-4 flex flex-col gap-3 flex-1">
                  <div>
                    {video.chapter?.trim() ? (
                      <p className="text-xs font-bold uppercase tracking-wide text-amber-700 line-clamp-1">
                        {video.chapter.trim()}
                      </p>
                    ) : null}
                    <p className="ott-panel__title font-semibold line-clamp-2">{video.title}</p>
                    <p className="ott-panel__muted text-xs mt-1">
                      {video.subjectName}
                      {video.classNumber ? ` · Class ${video.classNumber}` : ""}
                    </p>
                    {video.viewsUsed != null && video.viewsUsed > 0 ? (
                      <p className="text-xs text-sky-700 mt-0.5">
                        Watched {video.viewsUsed}
                        {video.maxViews != null ? ` / ${video.maxViews}` : ""} time
                        {video.viewsUsed === 1 ? "" : "s"}
                        {video.viewsRemaining === 0 ? " · limit reached" : ""}
                      </p>
                    ) : null}
                  </div>
                  {size > 0 ? (
                    <Badge variant="outline" className="w-fit">
                      {formatFileSize(size)}
                    </Badge>
                  ) : null}
                  {busy && typeof progress === "number" ? (
                    <div className="space-y-1">
                      <Progress value={progress} className="h-2" />
                      <p className="text-xs text-emerald-700 font-medium">Downloading {progress}%</p>
                    </div>
                  ) : null}
                  <div className="flex gap-2 mt-auto">
                    {showStream && !onDevice ? (
                      <Button
                        type="button"
                        size="sm"
                        className="flex-1 bg-sky-600 hover:bg-sky-700"
                        disabled={streamBusy || busy || isOttStreamLimitReached(video)}
                        onClick={() => void startStream(video)}
                      >
                        {streamBusy ? (
                          <Loader2 className="h-4 w-4 mr-1 animate-spin" />
                        ) : (
                          <Play className="h-4 w-4 mr-1 fill-current" />
                        )}
                        {isOttStreamLimitReached(video) ? "View limit reached" : "Watch now"}
                      </Button>
                    ) : null}
                    {onDevice && !busy ? (
                      <Button
                        type="button"
                        size="sm"
                        className="flex-1 bg-emerald-600 hover:bg-emerald-700"
                        onClick={() => void playLocal(video._id, video.title || "Video")}
                      >
                        <Play className="h-4 w-4 mr-1 fill-current" />
                        Play offline
                      </Button>
                    ) : null}
                    {showDownload ? (
                      <Button
                        type="button"
                        size="sm"
                        variant={onDevice ? "outline" : "default"}
                        className={
                          onDevice ? "flex-1" : "flex-1 bg-[#1A3557] hover:bg-[#152a45]"
                        }
                        disabled={busy || blocked || streamBusy}
                        onClick={() => void handleVideoDownload(video)}
                      >
                        {busy ? (
                          <>
                            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                            {typeof progress === "number" ? `Downloading ${progress}%` : "Downloading…"}
                          </>
                        ) : (
                          <>
                            <Download className="h-4 w-4 mr-2" />
                            {blocked
                              ? "Quota full"
                              : onDevice
                                ? "Re-save"
                                : "Download"}
                          </>
                        )}
                      </Button>
                    ) : null}
                  </div>
                </div>
              </div>
              </Fragment>
            );
          })}
        </div>
      )}

      <OttOfflinePlayerModal
        open={Boolean(player)}
        title={player?.title || ""}
        playbackUrl={player?.url || null}
        onClose={() => setPlayer(null)}
        contentId={player?.contentId}
        audience="student"
        screenProtectionEnabled={
          (quota as { screenProtectionEnabled?: boolean } | null)?.screenProtectionEnabled !== false
        }
        allowCastingEnabled={resolveAllowCasting(
          (quota as { allowCastingEnabled?: boolean } | null)?.allowCastingEnabled,
          (quota as { screenProtectionEnabled?: boolean } | null)?.screenProtectionEnabled !== false,
        )}
      />
      <OttStreamPlayerModal
        castUrls={pickDesktopCastUrls(streaming)}
        open={Boolean(streaming)}
        title={streaming?.title || ""}
        playbackUrl={streaming?.playbackUrl || null}
        screenProtectionEnabled={
          (quota as { screenProtectionEnabled?: boolean } | null)?.screenProtectionEnabled !== false
        }
        allowCastingEnabled={resolveAllowCasting(
          (quota as { allowCastingEnabled?: boolean } | null)?.allowCastingEnabled,
          (quota as { screenProtectionEnabled?: boolean } | null)?.screenProtectionEnabled !== false,
        )}
        onClose={() => setStreaming(null)}
        contentId={streaming?.contentId}
        audience="student"
        onPlaybackStarted={() => {
          const contentId = streaming?.contentId;
          if (!contentId) return;
          void confirmStudentOttStreamStart(contentId).then((result) => {
            applyStreamConfirm(contentId, result);
          });
        }}
      />
    </div>
  );
}
