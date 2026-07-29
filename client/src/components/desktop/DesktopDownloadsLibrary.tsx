import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Download, Film, Play, RefreshCw, Search, Trash2 } from "lucide-react";
import { OttOfflinePlayerModal } from "@/components/ott/OttOfflinePlayerModal";
import { OttActiveDownloadsBanner } from "@/components/ott/OttActiveDownloadsBanner";
import { DesktopDownloadsRefineCard, type DownloadsSortKey } from "@/components/desktop/DesktopDownloadsRefineCard";
import { fetchAuthUser } from "@/lib/auth-session";
import { getUser } from "@/lib/auth-utils";
import {
  cancelDesktopOttDownload,
  deleteDesktopOfflineOtt,
  formatDesktopOttBytes,
  getDesktopOfflineOtt,
  getDesktopOttPlaybackUrl,
  getResolvedDesktopOttScope,
  isDesktopOttAvailable,
  listDesktopOfflineOtt,
  DESKTOP_OTT_OFFLINE_CHANGED,
  subscribeDesktopOttProgress,
  type DesktopOfflineOttFile,
} from "@/lib/desktop-ott-offline";
import {
  fetchAdminOttDownloads,
  fetchTeacherOttDownloads,
} from "@/lib/ott/quota-api";
import { normalizeOttAccountId, type OttOfflineRole } from "@/lib/ott-offline-scope";
import { OttMobileOnlyGate } from "@/components/viswam-ott/OttMobileOnlyGate";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";
import {
  VdEmptyState,
  VdHero,
  VdIconButton,
  VdLoading,
  VdPage,
  VdStatsStrip,
  VdSurface,
} from "@/components/desktop/ui/premium";

type Props = {
  role: OttOfflineRole;
  browseOttHref: string;
};

function sortDownloads(files: DesktopOfflineOttFile[], sortBy: DownloadsSortKey): DesktopOfflineOttFile[] {
  const rows = [...files];
  rows.sort((a, b) => {
    switch (sortBy) {
      case "oldest":
        return a.downloadedAt.localeCompare(b.downloadedAt);
      case "title-asc":
        return a.title.localeCompare(b.title);
      case "title-desc":
        return b.title.localeCompare(a.title);
      case "size-desc":
        return (b.bytes || 0) - (a.bytes || 0);
      case "size-asc":
        return (a.bytes || 0) - (b.bytes || 0);
      default:
        return b.downloadedAt.localeCompare(a.downloadedAt);
    }
  });
  return rows;
}

function formatDownloadedAt(iso: string): string {
  try {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return "";
    return d.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
  } catch {
    return "";
  }
}

/** Offline OTT library — parity with mobile `OttDownloadsLibrary`. */
export function DesktopDownloadsLibrary({ role, browseOttHref }: Props) {
  const { toast } = useToast();
  const [location, setLocation] = useLocation();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [files, setFiles] = useState<DesktopOfflineOttFile[]>([]);
  const [serverDownloadCount, setServerDownloadCount] = useState(0);
  const [offlineScope, setOfflineScope] = useState(() => getResolvedDesktopOttScope(role));
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [downloadTitles, setDownloadTitles] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<DownloadsSortKey>("newest");
  const [filterProduct, setFilterProduct] = useState("all");
  const [filterClass, setFilterClass] = useState("all");
  const [filterSubject, setFilterSubject] = useState("all");
  const [player, setPlayer] = useState<{ title: string; url: string; contentId: string } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const user =
        ((await fetchAuthUser()) as { id?: unknown; _id?: unknown; userId?: unknown } | null) ??
        getUser();
      const accountId = normalizeOttAccountId(user);
      const nextScope = accountId ? `${role}:${accountId}` : role;
      if (!cancelled) setOfflineScope(nextScope);
    })();
    return () => {
      cancelled = true;
    };
  }, [role]);

  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!isDesktopOttAvailable()) {
      setFiles([]);
      setServerDownloadCount(0);
      setLoading(false);
      return;
    }
    if (!opts?.silent) setLoading(true);
    else setRefreshing(true);
    try {
      const rows = await listDesktopOfflineOtt(offlineScope);
      let server: Awaited<ReturnType<typeof fetchTeacherOttDownloads>> = [];
      if (role === "teacher") {
        server = await fetchTeacherOttDownloads();
        setServerDownloadCount(server.length);
      } else if (role === "admin") {
        server = await fetchAdminOttDownloads();
        setServerDownloadCount(server.length);
      } else {
        setServerDownloadCount(0);
      }
      const titleById = new Map<string, string>();
      for (const row of server) {
        const id = String(row.contentId || "").trim();
        const title = String(row.title || "").trim();
        if (id && title) titleById.set(id, title);
      }
      setFiles(
        rows.map((file) => {
          const current = String(file.title || "").trim();
          const better = titleById.get(file.contentId);
          if (
            better &&
            (!current || current === "Recovered download" || current === "Video")
          ) {
            return { ...file, title: better };
          }
          return file;
        }),
      );
    } catch {
      setFiles([]);
      setServerDownloadCount(0);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [offlineScope, role]);

  useEffect(() => {
    void load();
  }, [load, location]);

  useEffect(() => {
    const onFocus = () => void load({ silent: true });
    const onOfflineChanged = () => void load({ silent: true });
    window.addEventListener("focus", onFocus);
    window.addEventListener(DESKTOP_OTT_OFFLINE_CHANGED, onOfflineChanged);
    return () => {
      window.removeEventListener("focus", onFocus);
      window.removeEventListener(DESKTOP_OTT_OFFLINE_CHANGED, onOfflineChanged);
    };
  }, [load]);

  useEffect(() => {
    if (!isDesktopOttAvailable()) return;
    return subscribeDesktopOttProgress(({ contentId, percent, title }) => {
      setDownloadProgress((prev) => ({ ...prev, [contentId]: percent }));
      const nextTitle = String(title || "").trim();
      if (nextTitle && nextTitle !== "Recovered download") {
        setDownloadTitles((prev) =>
          prev[contentId] === nextTitle ? prev : { ...prev, [contentId]: nextTitle },
        );
      }
      if (percent >= 100) {
        window.setTimeout(() => {
          setDownloadProgress((prev) => {
            const next = { ...prev };
            delete next[contentId];
            return next;
          });
          setDownloadTitles((prev) => {
            const next = { ...prev };
            delete next[contentId];
            return next;
          });
          void load({ silent: true });
        }, 400);
      }
    });
  }, [load]);

  const activeDownloads = useMemo(() => {
    return Object.entries(downloadProgress).map(([id, percent]) => {
      const file = files.find((f) => f.contentId === id);
      const fileTitle = String(file?.title || "").trim();
      const progressTitle = String(downloadTitles[id] || "").trim();
      const title =
        (progressTitle && progressTitle !== "Recovered download" ? progressTitle : "") ||
        (fileTitle && fileTitle !== "Recovered download" ? fileTitle : "") ||
        "Video";
      return { id, title, percent };
    });
  }, [downloadProgress, downloadTitles, files]);

  const cancelActiveDownload = useCallback((contentId: string) => {
    void cancelDesktopOttDownload(contentId, role);
    setDownloadProgress((prev) => {
      const next = { ...prev };
      delete next[contentId];
      return next;
    });
    setDownloadTitles((prev) => {
      const next = { ...prev };
      delete next[contentId];
      return next;
    });
  }, [role]);

  const productOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) if (f.productCode?.trim()) set.add(f.productCode.trim());
    return Array.from(set).sort();
  }, [files]);

  const classOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) if (f.classNumber?.trim()) set.add(f.classNumber.trim());
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [files]);

  const subjectOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) {
      if (filterClass !== "all" && String(f.classNumber || "") !== filterClass) continue;
      const name = (f.subjectName || "").trim();
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [files, filterClass]);

  useEffect(() => {
    setFilterSubject("all");
  }, [filterClass]);

  useEffect(() => {
    setFilterClass("all");
    setFilterSubject("all");
  }, [filterProduct]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let rows = files;
    if (filterProduct !== "all") {
      rows = rows.filter((f) => (f.productCode || "").toUpperCase() === filterProduct.toUpperCase());
    }
    if (filterClass !== "all") {
      rows = rows.filter((f) => String(f.classNumber || "") === filterClass);
    }
    if (filterSubject !== "all") {
      rows = rows.filter((f) => (f.subjectName || "").trim() === filterSubject);
    }
    if (q) {
      rows = rows.filter(
        (f) =>
          f.title.toLowerCase().includes(q) ||
          (f.subjectName || "").toLowerCase().includes(q) ||
          (f.productCode || "").toLowerCase().includes(q),
      );
    }
    return sortDownloads(rows, sortBy);
  }, [files, query, sortBy, filterProduct, filterClass, filterSubject]);

  const totalBytes = useMemo(() => files.reduce((sum, f) => sum + (f.bytes || 0), 0), [files]);

  const playFile = async (item: DesktopOfflineOttFile) => {
    const verified = await getDesktopOfflineOtt(item.contentId, offlineScope);
    if (!verified?.localPath) {
      toast({
        title: "File not found on this device",
        description: "Remove this entry and download again when you are online.",
        variant: "destructive",
      });
      await load();
      return;
    }
    const url = await getDesktopOttPlaybackUrl(item.contentId, offlineScope);
    if (!url) {
      toast({
        title: "Cannot play offline video",
        description: "Try downloading this video again from My Programs.",
        variant: "destructive",
      });
      await load();
      return;
    }
    setPlayer({ title: item.title, url, contentId: item.contentId });
  };

  const deleteFile = async (item: DesktopOfflineOttFile) => {
    if (!window.confirm(`Remove "${item.title}" from this device?`)) return;
    if (player?.title === item.title) setPlayer(null);
    await deleteDesktopOfflineOtt(item.contentId, offlineScope);
    await load();
  };

  if (!isDesktopOttAvailable()) {
    return <OttMobileOnlyGate />;
  }

  if (loading) {
    return <VdLoading className="min-h-[50vh]" />;
  }

  return (
    <VdPage className="vd-downloads-page space-y-5">
      <div className="vd-downloads-hero-row">
        <VdHero
          gradient="navy"
          className="vd-downloads-hero !bg-gradient-to-br !from-[#080d1a] !via-[#0e1a30] !to-[#131f3a]"
        >
          <div className="relative z-[1]">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-3 py-1 text-[11px] font-bold uppercase tracking-[0.18em] text-[#f3d27c]">
              <Download className="h-3.5 w-3.5" />
              Offline library
            </div>
            <h1 className="mt-4 text-[36px] font-extrabold leading-none tracking-[-0.03em] text-[#f3d27c]">
              My downloads
            </h1>
            <p className="mt-3 max-w-[34rem] text-base leading-relaxed text-white">
              Saved on this device — play anytime without Wi‑Fi.
            </p>
            <div className="mt-6">
              <VdStatsStrip
                className="vd-downloads-stats"
                items={[
                  { label: "Videos", value: files.length },
                  {
                    label: "Storage used",
                    value: totalBytes > 0 ? formatDesktopOttBytes(totalBytes) : "—",
                  },
                ]}
              />
            </div>
          </div>
        </VdHero>
        <VdIconButton
          label="Refresh downloads"
          icon={RefreshCw}
          disabled={refreshing}
          className={cn("vd-downloads-refresh", refreshing && "[&_svg]:animate-spin")}
          onClick={() => void load({ silent: true })}
        />
      </div>

      {activeDownloads.length > 0 ? (
        <OttActiveDownloadsBanner
          variant="dark"
          items={activeDownloads}
          onCancel={cancelActiveDownload}
        />
      ) : null}

      {files.length > 0 ? (
        <>
          <DesktopDownloadsRefineCard
            productOptions={productOptions}
            classOptions={classOptions}
            subjectOptions={subjectOptions}
            selectedProduct={filterProduct}
            selectedClass={filterClass}
            selectedSubject={filterSubject}
            sortBy={sortBy}
            onProductChange={setFilterProduct}
            onClassChange={setFilterClass}
            onSubjectChange={setFilterSubject}
            onSortChange={setSortBy}
          />

          <div className="vd-downloads-search">
            <Search className="vd-downloads-search__icon" />
            <input
              className="vd-field-input vd-downloads-search__input"
              placeholder="Search downloads"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </>
      ) : null}

      {filtered.length === 0 ? (
        <VdEmptyState
          icon={Film}
          message={
            files.length === 0
              ? serverDownloadCount > 0
                ? `Your account shows ${serverDownloadCount} download${serverDownloadCount === 1 ? "" : "s"} this month, but no video files are on this device yet. Open My Programs, tap a video, and choose Download again.`
                : "Open My Programs, tap Download on a video, and it will appear here for offline viewing."
              : "No matching downloads. Try clearing your filters or search."
          }
          action={
            files.length === 0 ? (
              <button
                type="button"
                className="vd-btn vd-btn--accent"
                onClick={() => setLocation(browseOttHref)}
              >
                Browse classes
              </button>
            ) : undefined
          }
        />
      ) : (
        <ul className="vd-downloads-list">
          {filtered.map((item) => {
            const savedOn = formatDownloadedAt(item.downloadedAt);
            const meta = [
              item.bytes ? formatDesktopOttBytes(item.bytes) : "Saved locally",
              savedOn || null,
              item.subjectName || null,
              item.classNumber ? `Class ${item.classNumber}` : null,
            ]
              .filter(Boolean)
              .join(" · ");

            return (
              <li key={item.contentId}>
                <VdSurface className="vd-download-card" padding={false}>
                  <button
                    type="button"
                    className="vd-download-card__thumb vd-pressable"
                    onClick={() => void playFile(item)}
                    aria-label={`Play ${item.title}`}
                  >
                    <Play className="h-8 w-8" />
                  </button>
                  <div className="vd-download-card__body">
                    <p className="vd-download-card__title">{item.title}</p>
                    <p className="vd-download-card__meta">{meta}</p>
                    <div className="vd-download-card__actions">
                      <button
                        type="button"
                        className="vd-btn vd-btn--accent !h-9 !px-4 !text-sm"
                        onClick={() => void playFile(item)}
                      >
                        <Play className="h-3.5 w-3.5" />
                        Play
                      </button>
                      <button
                        type="button"
                        className="vd-row-action vd-row-action--danger"
                        onClick={() => void deleteFile(item)}
                        aria-label={`Delete ${item.title}`}
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                </VdSurface>
              </li>
            );
          })}
        </ul>
      )}

      <OttOfflinePlayerModal
        open={!!player}
        title={player?.title || "Video"}
        playbackUrl={player?.url || null}
        onClose={() => setPlayer(null)}
        contentId={player?.contentId}
        audience={role}
      />
    </VdPage>
  );
}
