import { useCallback, useEffect, useState } from "react";
import { useLocation } from "wouter";
import { ArrowLeft, Download, Loader2, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OttMobileOnlyGate } from "@/components/viswam-ott/OttMobileOnlyGate";
import { OttOfflinePlayerModal } from "@/components/ott/OttOfflinePlayerModal";
import { OttStreamPlayerModal } from "@/components/ott/OttStreamPlayerModal";
import {
  downloadDesktopOfflineOtt,
  getDesktopOttPlaybackUrl,
  isDesktopOttAvailable,
  type OttDesktopScope,
} from "@/lib/desktop-ott-offline";
import { resolveOttOfflineScope } from "@/lib/ott-offline-scope";
import {
  confirmAdminOttDownload,
  confirmAdminOttStreamStart,
  confirmStudentOttDownload,
  confirmStudentOttStreamStart,
  confirmTeacherOttDownload,
  confirmTeacherOttStreamStart,
  fetchAdminSchoolOttQuota,
  fetchStudentOttQuota,
  fetchTeacherOttQuota,
  requestAdminOttDownload,
  requestAdminOttStream,
  requestStudentOttDownload,
  requestStudentOttStream,
  requestTeacherOttDownload,
  requestTeacherOttStream,
  resolveOttDownloadHref,
  resolveOttMode,
  type OttStreamPayload,
  type SchoolOttQuota,
  viewLimitToast,
} from "@/lib/ott/quota-api";
import { useToast } from "@/hooks/use-toast";

type Props = {
  contentId: string;
};

function resolveScope(role: string): OttDesktopScope {
  if (role === "admin") return resolveOttOfflineScope("admin");
  if (role === "teacher") return resolveOttOfflineScope("teacher");
  return resolveOttOfflineScope("student");
}

function dashboardBackHref(role: string): string {
  if (role === "admin") return "/admin/dashboard?tab=eduott";
  if (role === "teacher") return "/teacher/dashboard?tab=content";
  return "/edu-ott";
}

/** Play Viswam OTT from Learning paths / periods / deep links (web + desktop EXE). */
export function OttWatchFromLink({ contentId }: Props) {
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const role = localStorage.getItem("userRole") || "student";
  const scope = resolveScope(role);
  const desktop = isDesktopOttAvailable();

  const [loading, setLoading] = useState(true);
  const [quota, setQuota] = useState<SchoolOttQuota | null>(null);
  const [title, setTitle] = useState("Video");
  const [offlineUrl, setOfflineUrl] = useState<string | null>(null);
  const [streaming, setStreaming] = useState<OttStreamPayload | null>(null);
  const [showGate, setShowGate] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [busy, setBusy] = useState(false);

  const ottMode = resolveOttMode(quota);
  const showDownload = ottMode === "download" || ottMode === "hybrid";
  const showStream =
    (ottMode === "stream" || ottMode === "hybrid") && quota?.streamingEnabled !== false;

  const loadQuota = useCallback(async () => {
    if (role === "teacher") return fetchTeacherOttQuota();
    if (role === "admin") return fetchAdminSchoolOttQuota();
    if (role === "student") return fetchStudentOttQuota();
    return null;
  }, [role]);

  const startStream = useCallback(async () => {
    setBusy(true);
    try {
      const res =
        role === "admin"
          ? await requestAdminOttStream(contentId)
          : role === "teacher"
            ? await requestTeacherOttStream(contentId)
            : role === "student"
              ? await requestStudentOttStream(contentId)
              : { ok: false as const, message: "Streaming not available" };
      if (!res.ok || !res.data?.playbackUrl) {
        toast({
          ...viewLimitToast(res.code, res.message),
          variant: "destructive",
        });
        setShowActions(true);
        return;
      }
      setStreaming({
        ...res.data,
        title: res.data.title || title,
      });
      setShowActions(false);
    } finally {
      setBusy(false);
    }
  }, [contentId, role, title, toast]);

  const saveAndPlay = useCallback(async () => {
    if (!desktop || !showDownload) return;
    setBusy(true);
    try {
      const req =
        role === "admin"
          ? await requestAdminOttDownload(contentId)
          : role === "teacher"
            ? await requestTeacherOttDownload(contentId)
            : role === "student"
              ? await requestStudentOttDownload(contentId)
              : { ok: false as const, message: "Download not available" };
      if (!req.ok || !req.data?.downloadUrl) {
        toast({
          title: "Cannot save video",
          description: req.message || "Download unavailable",
          variant: "destructive",
        });
        return;
      }
      const bytes = req.data.bytes || 0;
      const href = resolveOttDownloadHref(req.data.downloadUrl);
      await downloadDesktopOfflineOtt(
        contentId,
        href,
        req.data.title || title,
        scope,
      );
      if (!req.data.alreadyDownloaded) {
        if (role === "admin") await confirmAdminOttDownload(contentId, bytes);
        else if (role === "teacher") await confirmTeacherOttDownload(contentId, bytes);
        else if (role === "student") await confirmStudentOttDownload(contentId, bytes);
      }
      const local = await getDesktopOttPlaybackUrl(contentId, scope);
      if (local) {
        setTitle(req.data.title || title);
        setOfflineUrl(local);
        setShowActions(false);
      }
    } catch (err) {
      toast({
        title: "Save failed",
        description: err instanceof Error ? err.message : "Try again on Wi‑Fi",
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }, [contentId, desktop, role, scope, showDownload, title, toast]);

  useEffect(() => {
    if (!contentId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setShowGate(false);
      setShowActions(false);
      setOfflineUrl(null);
      setStreaming(null);

      const q = await loadQuota();
      if (cancelled) return;
      setQuota(q);

      const mode = resolveOttMode(q);
      const canStream =
        (mode === "stream" || mode === "hybrid") && q?.streamingEnabled !== false;
      const canDownload = mode === "download" || mode === "hybrid";

      if (desktop) {
        const local = await getDesktopOttPlaybackUrl(contentId, scope);
        if (cancelled) return;
        if (local) {
          setOfflineUrl(local);
          setLoading(false);
          return;
        }
      }

      if (canStream && desktop) {
        const res =
          role === "admin"
            ? await requestAdminOttStream(contentId)
            : role === "teacher"
              ? await requestTeacherOttStream(contentId)
              : role === "student"
                ? await requestStudentOttStream(contentId)
                : { ok: false as const };
        if (cancelled) return;
        if (res.ok && res.data?.playbackUrl) {
          setTitle(res.data.title || "Video");
          setStreaming({
            ...res.data,
            title: res.data.title || "Video",
          });
          setLoading(false);
          return;
        }
      }

      if (desktop && canDownload) {
        setShowActions(true);
        setLoading(false);
        return;
      }

      if (canStream && desktop) {
        setShowActions(true);
        setLoading(false);
        return;
      }

      setShowGate(true);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [contentId, desktop, loadQuota, role, scope]);

  if (loading) {
    return (
      <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-slate-600">
        <Loader2 className="h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-sm">Opening Viswam OTT…</p>
      </div>
    );
  }

  if (showGate) {
    return <OttMobileOnlyGate />;
  }

  return (
    <div className="min-h-[50vh] bg-[#F8F6F1] px-4 py-8">
      <div className="mx-auto max-w-lg">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mb-4"
          onClick={() => setLocation(dashboardBackHref(role))}
        >
          <ArrowLeft className="h-4 w-4 mr-1" />
          Back
        </Button>

        {showActions ? (
          <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-sm space-y-4">
            <div>
              <h1 className="text-lg font-bold text-[#1A3557]">{title}</h1>
              <p className="text-sm text-slate-600 mt-1">
                {desktop
                  ? "Save this video inside the app to watch offline, or stream online if enabled."
                  : "Choose how to watch this Viswam OTT video."}
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row">
              {showStream ? (
                <Button
                  type="button"
                  className="bg-sky-600 hover:bg-sky-700 flex-1"
                  disabled={busy}
                  onClick={() => void startStream()}
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Play className="h-4 w-4 mr-2 fill-current" />
                  )}
                  Watch now
                </Button>
              ) : null}
              {showDownload && desktop ? (
                <Button
                  type="button"
                  className="bg-[#1A3557] hover:bg-[#152a45] flex-1"
                  disabled={busy}
                  onClick={() => void saveAndPlay()}
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4 mr-2" />
                  )}
                  Save &amp; watch
                </Button>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>

      <OttOfflinePlayerModal
        open={Boolean(offlineUrl)}
        title={title}
        playbackUrl={offlineUrl}
        contentId={contentId}
        audience={role === "admin" ? "admin" : role === "teacher" ? "teacher" : "student"}
        screenProtectionEnabled={quota?.screenProtectionEnabled !== false}
        onClose={() => {
          setOfflineUrl(null);
          setLocation(dashboardBackHref(role));
        }}
      />
      <OttStreamPlayerModal
        open={Boolean(streaming)}
        title={streaming?.title || title}
        playbackUrl={streaming?.playbackUrl || null}
        contentId={streaming?.contentId || contentId}
        audience={role === "admin" ? "admin" : role === "teacher" ? "teacher" : "student"}
        screenProtectionEnabled={quota?.screenProtectionEnabled !== false}
        onClose={() => {
          setStreaming(null);
          setLocation(dashboardBackHref(role));
        }}
        onPlaybackStarted={() => {
          if (!streaming?.contentId) return;
          if (role === "admin") void confirmAdminOttStreamStart(streaming.contentId);
          else if (role === "teacher") void confirmTeacherOttStreamStart(streaming.contentId);
          else if (role === "student") void confirmStudentOttStreamStart(streaming.contentId);
        }}
      />
    </div>
  );
}
