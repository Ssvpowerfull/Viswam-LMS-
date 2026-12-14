import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import {
  Download,
  HardDrive,
  Loader2,
  Monitor,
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
import { OttActiveDownloadsBanner } from "@/components/ott/OttActiveDownloadsBanner";
import { formatFileSize } from "@/lib/format-bytes";
import {
  sortVideosByChapter,
  videoCatalogChapterLabel,
  videoCatalogShowsChapterHeader,
} from "@/lib/catalog-order";
import {
  confirmTeacherOttDownload,
  confirmTeacherOttStreamStart,
  fetchDesktopAppInfo,
  fetchTeacherOttCatalog,
  fetchTeacherOttDownloads,
  fetchTeacherOttQuota,
  isOttStreamLimitReached,
  normalizeOttDownloadUrl,
  requestTeacherOttDownload,
  requestTeacherOttStream,
  resolveOttMode,
  viewLimitToast,
  type DesktopAppInfo,
  type OttStreamConfirmResult,
  type OttStreamPayload,
  type SchoolOttQuota,
  type TeacherOttDownload,
  type TeacherOttVideo,
} from "@/lib/ott/quota-api";
import { normalizeTeacherProductCode } from "@/lib/teacher-api";
import {
  downloadDesktopOfflineOtt,
  cancelDesktopOttDownload,
  getDesktopOttPlaybackUrl,
  getDesktopOttStorageStats,
  isDesktopOttAvailable,
  listDesktopOfflineOtt,
  notifyDesktopOttOfflineChanged,
  promptOttInAppOnly,
  refreshDesktopOfflineOtt,
  subscribeDesktopOttProgress,
  type DesktopOfflineOttFile,
} from "@/lib/desktop-ott-offline";
import { useToast } from "@/hooks/use-toast";
import { resolveMediaUrl } from "@/lib/media-url";
import { PRODUCT_NAME } from "@/lib/brand";
import {
  classFilterValuesMatch,
  catalogItemMatchesSubjectFilter,
  subjectNameMatchesFilter,
} from "@/lib/subject-names";

type Props = {
  selectedProduct?: string;
  classFilter?: string;
  subjectFilter?: string;
};

export function TeacherOttPanel({
  selectedProduct = "all",
  classFilter = "all",
  subjectFilter = "all",
}: Props) {
  const { toast } = useToast();
  const desktopApp = isDesktopOttAvailable();
  const [loading, setLoading] = useState(true);
  const [quota, setQuota] = useState<SchoolOttQuota | null>(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [videos, setVideos] = useState<TeacherOttVideo[]>([]);
  const [downloads, setDownloads] = useState<TeacherOttDownload[]>([]);
  const [localFiles, setLocalFiles] = useState<DesktopOfflineOttFile[]>([]);
  const [desktopInstaller, setDesktopInstaller] = useState<DesktopAppInfo | null>(null);
  const [search, setSearch] = useState("");
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [player, setPlayer] = useState<{ title: string; url: string; contentId: string } | null>(
    null,
  );
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [streamBusyId, setStreamBusyId] = useState<string | null>(null);
  const [appStorage, setAppStorage] = useState({ count: 0, bytes: 0 });
  const [usageRefreshKey, setUsageRefreshKey] = useState(0);

  const ottMode = resolveOttMode(quota);
  const showDownload = ottMode === "download" || ottMode === "hybrid";
  const showStream =
    (ottMode === "stream" || ottMode === "hybrid") && quota?.streamingEnabled !== false;

  const refreshAppStorage = useCallback(async () => {
    if (!desktopApp) return;
    const [local, stats] = await Promise.all([
      refreshDesktopOfflineOtt("teacher"),
      getDesktopOttStorageStats("teacher"),
    ]);
    setLocalFiles(local);
    setAppStorage(stats);
  }, [desktopApp]);

  const localIds = useMemo(
    () => new Set(localFiles.map((f) => String(f.contentId))),
    [localFiles],
  );

  const [catalogError, setCatalogError] = useState("");
  const loadAll = useCallback(async () => {
    setLoading(true);
    setQuotaLoading(true);
    setCatalogError("");
    const [q, catalog, saved, desktop, local] = await Promise.all([
      fetchTeacherOttQuota(),
      fetchTeacherOttCatalog().catch((err) => {
        setCatalogError(loadErrorMessage(err, "OTT videos"));
        return [];
      }),
      fetchTeacherOttDownloads().catch((err) => {
        setCatalogError(loadErrorMessage(err, "saved downloads"));
        return [];
      }),
      desktopApp ? Promise.resolve(null) : fetchDesktopAppInfo(),
      desktopApp ? listDesktopOfflineOtt("teacher") : Promise.resolve([]),
    ]);
    setQuota(q);
    setVideos(catalog);
    setDownloads(saved);
    setDesktopInstaller(desktop);
    setLocalFiles(local);
    if (desktopApp) {
      const stats = await getDesktopOttStorageStats("teacher");
      setAppStorage(stats);
    }
    setQuotaLoading(false);
    setLoading(false);
  }, [desktopApp]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    const onFocus = () => void loadAll();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [loadAll]);

  useEffect(() => {
    if (!desktopApp) return;
    return subscribeDesktopOttProgress(({ contentId, percent }) => {
      setDownloadProgress((prev) => ({ ...prev, [contentId]: percent }));
    });
  }, [desktopApp]);

  const activeDownloads = useMemo(() => {
    return Object.entries(downloadProgress).map(([id, percent]) => {
      const video = videos.find((v) => String(v._id) === id);
      return { id, title: video?.title || "Video", percent };
    });
  }, [downloadProgress, videos]);

  const cancelActiveDownload = useCallback((contentId: string) => {
    void cancelDesktopOttDownload(contentId, "teacher");
    setDownloadProgress((prev) => {
      const next = { ...prev };
      delete next[contentId];
      return next;
    });
  }, []);

  const scopedVideos = useMemo(() => {
    if (selectedProduct === "all") return videos;
    const want = normalizeTeacherProductCode(selectedProduct);
    return videos.filter(
      (v) => normalizeTeacherProductCode(v.productCode) === want,
    );
  }, [videos, selectedProduct]);

  const filteredBrowse = useMemo(() => {
    const term = search.trim().toLowerCase();
    const rows = scopedVideos.filter((v) => {
      if (classFilter !== "all" && !classFilterValuesMatch(String(v.classNumber || ""), classFilter)) {
        return false;
      }
      if (subjectFilter !== "all" && !catalogItemMatchesSubjectFilter(v, subjectFilter)) {
        return false;
      }
      if (!term) return true;
      return (
        v.title?.toLowerCase().includes(term) ||
        v.chapter?.toLowerCase().includes(term) ||
        v.subjectName?.toLowerCase().includes(term) ||
        String(v.classNumber || "").includes(term)
      );
    });
    return sortVideosByChapter(rows);
  }, [scopedVideos, search, classFilter, subjectFilter]);

  const playLocal = useCallback(
    async (contentId: string, title: string) => {
      if (!desktopApp) return;
      const url = await getDesktopOttPlaybackUrl(contentId, "teacher");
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
    [desktopApp, toast],
  );

  const saveVideoToApp = useCallback(
    async (video: TeacherOttVideo, autoPlay = true) => {
      const id = video._id;
      if (downloadProgress[id] !== undefined) return false;

      setDownloadProgress((prev) => ({ ...prev, [id]: 0 }));
      try {
        const req = await requestTeacherOttDownload(video._id);
        if (!req.ok || !req.data?.downloadUrl) {
          toast({
            title: "Cannot save video",
            description: req.message || "Download URL unavailable",
            variant: "destructive",
          });
          return false;
        }

        const bytes = req.data.bytes || video.size || 0;
        const href = normalizeOttDownloadUrl(req.data.downloadUrl);
        await downloadDesktopOfflineOtt(video._id, href, video.title || "Video", "teacher", {
          classNumber: video.classNumber,
          subjectName: video.subjectName,
          productCode: video.productCode,
        });

        if (!req.data.alreadyDownloaded) {
          const confirm = await confirmTeacherOttDownload(video._id, bytes);
          if (confirm.quota) setQuota(confirm.quota);
        }

        await refreshAppStorage();
        notifyDesktopOttOfflineChanged("teacher");
        // the save already succeeded; a failed list refresh must not be reported as "Save failed"
        const saved = await fetchTeacherOttDownloads().catch(() => null);
        if (saved) setDownloads(saved);
        const q = await fetchTeacherOttQuota();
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
        const res = await requestTeacherOttStream(video._id);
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
        description: "Your school admin has disabled OTT downloads. Contact super admin.",
        variant: "destructive",
      });
      return;
    }
    if (quota && quota.canDownloadMore === false && !localIds.has(video._id)) {
      toast({
        title: "Quota exceeded",
        description: `Your monthly limit of ${quota.schoolMonthlyDownloadGB} GB is used. Try again next month.`,
        variant: "destructive",
      });
      return;
    }

    if (desktopApp) {
      if (localIds.has(video._id)) {
        await playLocal(video._id, video.title || "Video");
        return;
      }
      await saveVideoToApp(video, true);
      return;
    }

    promptOttInAppOnly(toast);
  };

  const desktopHref = desktopInstaller?.downloadUrl
    ? normalizeOttDownloadUrl(desktopInstaller.downloadUrl)
    : "";

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-slate-600">
        <Loader2 className="mr-2 h-5 w-5 animate-spin text-emerald-600" />
        Loading Viswam OTT…
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-slate-200 bg-gradient-to-br from-[#0f172a] to-[#1A3557] p-5 text-white">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-white/10">
              <Tv className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold">Viswam OTT</h2>
              <p className="text-sm text-white/80 max-w-xl">
                {showStream && !showDownload
                  ? "Watch lessons online. Streaming view limits apply per video."
                  : showStream && showDownload
                    ? desktopApp
                      ? "Watch now online or save for offline on this device (quota applies once per video)."
                      : "Watch now in your browser, or install the desktop app to save videos offline."
                    : desktopApp
                      ? "Save once — uses your monthly quota one time. Replay with Play offline anytime (no extra GB)."
                      : "Download videos for offline viewing. Use the Windows desktop app for in-app playback."}
              </p>
            </div>
          </div>
          {desktopApp ? (
            <Badge className="bg-emerald-500/20 text-emerald-100 border-emerald-400/40">
              Desktop · offline library
            </Badge>
          ) : null}
        </div>
      </div>

      <OttMonthlyQuotaCard quota={quota} loading={quotaLoading} variant="teacher" />
      <OttUsagePanel audience="teacher" refreshKey={usageRefreshKey} />

      {desktopApp ? (
        <div className="ott-storage rounded-xl border p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <HardDrive className="ott-storage__icon h-5 w-5" />
            <div>
              <p className="ott-storage__title font-semibold">Offline library (this device)</p>
              <p className="ott-storage__muted text-sm">
                {appStorage.count} video{appStorage.count === 1 ? "" : "s"} available offline on
                this PC · unlimited replays · your GB quota above is tracked on your account, not
                this device
              </p>
            </div>
          </div>
          <Badge className="ott-storage__badge">{appStorage.count} in library</Badge>
        </div>
      ) : null}

      {!desktopApp ? (
        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-slate-100">
                <Monitor className="h-5 w-5 text-slate-700" />
              </div>
              <div>
                <h3 className="font-semibold text-slate-900">{PRODUCT_NAME} Desktop (.exe)</h3>
                <p className="text-xs text-slate-600 mt-1 max-w-lg">
                  {desktopInstaller?.description ||
                    "Install the Windows desktop app to save and play OTT videos inside the app."}
                </p>
              </div>
            </div>
            {desktopInstaller?.available && desktopHref ? (
              <Button asChild className="bg-[#1A3557] hover:bg-[#152a45]">
                <a href={desktopHref} download={desktopInstaller.fileName}>
                  <Download className="h-4 w-4 mr-2" />
                  Download desktop app
                </a>
              </Button>
            ) : (
              <Badge variant="outline" className="text-amber-800 border-amber-300 bg-amber-50">
                Desktop installer not hosted yet
              </Badge>
            )}
          </div>
        </div>
      ) : null}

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

      {catalogError ? <LoadError message={catalogError} onRetry={() => void loadAll()} /> : null}

      {catalogError && filteredBrowse.length === 0 ? null : filteredBrowse.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-12 text-center">
          <Tv className="mx-auto mb-4 h-12 w-12 text-slate-300" />
          <h3 className="text-lg font-semibold text-slate-700">No OTT videos in your scope</h3>
          <p className="mt-2 text-sm text-slate-500">
            Try a different product, class, or subject filter above.
          </p>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {filteredBrowse.map((video, index) => {
            const onDevice = localIds.has(video._id);
            const saved = onDevice;
            const size = Number(video.size) || 0;
            const busy = downloadProgress[video._id] !== undefined;
            const streamBusy = streamBusyId === video._id;
            const progress = downloadProgress[video._id];
            const blocked =
              quota?.downloadsEnabled === false ||
              (quota?.canDownloadMore === false && !onDevice);

            const thumb = video.thumbnailUrl ? resolveMediaUrl(video.thumbnailUrl) : "";

            return (
              <Fragment key={video._id}>
              {videoCatalogShowsChapterHeader(filteredBrowse, index) ? (
                <h3 className="col-span-full pt-2 text-sm font-bold uppercase tracking-wide" style={{ color: "var(--m-text)" }}>
                  {videoCatalogChapterLabel(video.chapter)}
                </h3>
              ) : null}
              <div
                className="ott-mobile-card flex flex-col overflow-hidden rounded-xl border shadow-sm"
                style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
              >
                <div className="relative aspect-video bg-gradient-to-br from-[#1A3557] to-[#0B1F3A]">
                  {thumb ? (
                    <img src={thumb} alt={video.title} className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center">
                      <Tv className="h-10 w-10 text-white/40" />
                    </div>
                  )}
                  <div className="absolute left-1/2 top-1/2 flex h-11 w-11 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full" style={{ background: "rgba(0,0,0,0.55)", border: "1px solid rgba(255,255,255,0.35)" }}>
                    <Play className="h-5 w-5 fill-white text-white" />
                  </div>
                  {onDevice ? (
                    <CheckCircle2 className="absolute right-2 top-2 h-5 w-5 text-emerald-300" />
                  ) : null}
                </div>
                <div className="flex flex-1 flex-col gap-3 p-4">
                  <div>
                    {video.chapter?.trim() ? (
                      <p className="text-xs font-bold uppercase tracking-wide text-amber-400 line-clamp-1">
                        {video.chapter.trim()}
                      </p>
                    ) : null}
                    <p className="line-clamp-2 font-semibold" style={{ color: "var(--m-text)" }}>{video.title}</p>
                    <p className="mt-1 text-xs" style={{ color: "var(--m-text-muted)" }}>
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
                    {desktopApp && onDevice && !busy ? (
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
                            {blocked ? "Quota full" : onDevice ? "Re-save" : "Download"}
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
        audience="teacher"
        screenProtectionEnabled={
          (quota as { screenProtectionEnabled?: boolean } | null)?.screenProtectionEnabled !== false
        }
      />
      <OttStreamPlayerModal
        open={Boolean(streaming)}
        title={streaming?.title || ""}
        playbackUrl={streaming?.playbackUrl || null}
        screenProtectionEnabled={
          (quota as { screenProtectionEnabled?: boolean } | null)?.screenProtectionEnabled !== false
        }
        onClose={() => setStreaming(null)}
        contentId={streaming?.contentId}
        audience="teacher"
        castUrls={pickDesktopCastUrls(streaming)}
        onPlaybackStarted={() => {
          const contentId = streaming?.contentId;
          if (!contentId) return;
          void confirmTeacherOttStreamStart(contentId).then((result) => {
            applyStreamConfirm(contentId, result);
          });
        }}
      />
    </div>
  );
}
