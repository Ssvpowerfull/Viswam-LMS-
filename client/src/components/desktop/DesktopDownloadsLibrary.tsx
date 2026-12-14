import { LoadError } from "@/components/LoadError";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { CheckSquare, Download, Film, Play, RefreshCw, Square, Trash2 } from "lucide-react";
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
  fetchAdminSchoolOttQuota,
  fetchTeacherOttDownloads,
  fetchTeacherOttQuota,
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
  // Device storage and the server are read separately so one failing never looks like "no downloads" (HUI-041).
  const [libraryError, setLibraryError] = useState("");
  const [serverError, setServerError] = useState("");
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
  const [screenProtectionOn, setScreenProtectionOn] = useState(true);
  const [selecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());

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
    setLibraryError("");
    setServerError("");
    let rows: Awaited<ReturnType<typeof listDesktopOfflineOtt>>;
    try {
      rows = await listDesktopOfflineOtt(offlineScope);
    } catch {
      setFiles([]);
      setLibraryError("Could not read the videos saved on this device.");
      setLoading(false);
      setRefreshing(false);
      return;
    }
    let server: Awaited<ReturnType<typeof fetchTeacherOttDownloads>> = [];
    try {
      if (role === "teacher") {
        const [downloads, quota] = await Promise.all([
          fetchTeacherOttDownloads(),
          fetchTeacherOttQuota(),
        ]);
        server = downloads;
        setServerDownloadCount(server.length);
        if (quota) setScreenProtectionOn(quota.screenProtectionEnabled !== false);
      } else if (role === "admin") {
        const [downloads, quota] = await Promise.all([
          fetchAdminOttDownloads(),
          fetchAdminSchoolOttQuota(),
        ]);
        server = downloads;
        setServerDownloadCount(server.length);
        if (quota) setScreenProtectionOn(quota.screenProtectionEnabled !== false);
      } else {
        setServerDownloadCount(0);
      }
    } catch {
      setServerError("Could not reach the server, so some titles and your monthly download count may be missing.");
    }
    try {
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
    for (const f of files) {
      if (
        filterProduct !== "all" &&
        (f.productCode || "").toUpperCase() !== filterProduct.toUpperCase()
      ) {
        continue;
      }
      if (f.classNumber?.trim()) set.add(f.classNumber.trim());
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  }, [files, filterProduct]);

  const subjectOptions = useMemo(() => {
    const set = new Set<string>();
    for (const f of files) {
      if (
        filterProduct !== "all" &&
        (f.productCode || "").toUpperCase() !== filterProduct.toUpperCase()
      ) {
        continue;
      }
      if (filterClass !== "all" && String(f.classNumber || "") !== filterClass) continue;
      const name = (f.subjectName || "").trim();
      if (name) set.add(name);
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [files, filterProduct, filterClass]);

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

  useEffect(() => {
    if (files.length === 0) {
      setSelecting(false);
      setSelectedIds((prev) => (prev.size === 0 ? prev : new Set()));
      return;
    }
    const visible = new Set(filtered.map((f) => f.contentId));
    setSelectedIds((prev) => {
      if (prev.size === 0) return prev;
      const next = new Set([...prev].filter((id) => visible.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [files.length, filtered]);

  const allVisibleSelected =
    filtered.length > 0 && filtered.every((f) => selectedIds.has(f.contentId));

  const exitSelectMode = () => {
    setSelecting(false);
    setSelectedIds(new Set());
  };

  const toggleSelect = (contentId: string) => {
    setSelecting(true);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(contentId)) next.delete(contentId);
      else next.add(contentId);
      return next;
    });
  };

  const selectAllVisible = () => {
    setSelecting(true);
    setSelectedIds(new Set(filtered.map((f) => f.contentId)));
  };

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
    if (player?.contentId === item.contentId) setPlayer(null);
    await deleteDesktopOfflineOtt(item.contentId, offlineScope);
    await load();
  };

  const deleteSelected = async () => {
    const items = filtered.filter((f) => selectedIds.has(f.contentId));
    if (items.length === 0) return;
    const confirmed =
      items.length === 1
        ? window.confirm(`Remove "${items[0].title}" from this device?`)
        : window.confirm(`Remove ${items.length} videos from this device?`);
    if (!confirmed) return;
    if (player && items.some((item) => item.contentId === player.contentId)) setPlayer(null);
    for (const item of items) {
      await deleteDesktopOfflineOtt(item.contentId, offlineScope);
    }
    exitSelectMode();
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
        <div className="vd-downloads-hero-actions">
          {files.length > 0 && !selecting ? (
            <button
              type="button"
              className="vd-btn vd-btn--outline vd-downloads-select"
              onClick={() => setSelecting(true)}
            >
              Select
            </button>
          ) : null}
          <VdIconButton
            label="Refresh downloads"
            icon={RefreshCw}
            disabled={refreshing}
            className={cn("vd-downloads-refresh", refreshing && "[&_svg]:animate-spin")}
            onClick={() => void load({ silent: true })}
          />
        </div>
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
            query={query}
            onProductChange={setFilterProduct}
            onClassChange={setFilterClass}
            onSubjectChange={setFilterSubject}
            onSortChange={setSortBy}
            onQueryChange={setQuery}
            onClearFilters={() => {
              setFilterProduct("all");
              setFilterClass("all");
              setFilterSubject("all");
              setQuery("");
              setSortBy("newest");
            }}
          />
        </>
      ) : null}

      {selecting && files.length > 0 ? (
        <div className="vd-downloads-select-bar" role="toolbar" aria-label="Download selection">
          <button type="button" className="vd-btn vd-btn--ghost" onClick={exitSelectMode}>
            Cancel
          </button>
          <p className="vd-downloads-select-bar__meta">
            {selectedIds.size} selected
          </p>
          <button
            type="button"
            className="vd-btn vd-btn--outline"
            onClick={allVisibleSelected ? () => setSelectedIds(new Set()) : selectAllVisible}
          >
            {allVisibleSelected ? "Clear" : "Select all"}
          </button>
          <button
            type="button"
            className="vd-btn vd-btn--danger"
            disabled={selectedIds.size === 0}
            onClick={() => void deleteSelected()}
          >
            <Trash2 className="h-4 w-4" />
            Delete{selectedIds.size > 0 ? ` (${selectedIds.size})` : ""}
          </button>
        </div>
      ) : null}

      {libraryError || serverError ? (
        <LoadError className="mb-4" message={libraryError || serverError} onRetry={() => void load()} />
      ) : null}

      {libraryError ? null : filtered.length === 0 ? (
        <VdEmptyState
          icon={Film}
          message={
            files.length === 0
              ? !serverError && serverDownloadCount > 0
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
            const selected = selectedIds.has(item.contentId);

            return (
              <li
                key={item.contentId}
                onContextMenu={(e) => {
                  e.preventDefault();
                  toggleSelect(item.contentId);
                }}
              >
                <VdSurface
                  className={cn("vd-download-card", selected && "vd-download-card--selected")}
                  padding={false}
                >
                  {selecting ? (
                    <button
                      type="button"
                      className="vd-download-card__check"
                      onClick={() => toggleSelect(item.contentId)}
                      aria-pressed={selected}
                      aria-label={`${selected ? "Deselect" : "Select"} ${item.title}`}
                    >
                      {selected ? (
                        <CheckSquare className="h-5 w-5" />
                      ) : (
                        <Square className="h-5 w-5" />
                      )}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className="vd-download-card__thumb vd-pressable"
                    onClick={() => {
                      if (selecting) toggleSelect(item.contentId);
                      else void playFile(item);
                    }}
                    aria-label={selecting ? `${selected ? "Deselect" : "Select"} ${item.title}` : `Play ${item.title}`}
                  >
                    <Play className="h-8 w-8" />
                  </button>
                  <div
                    className="vd-download-card__body"
                    onClick={selecting ? () => toggleSelect(item.contentId) : undefined}
                    role={selecting ? "button" : undefined}
                  >
                    <p className="vd-download-card__title">{item.title}</p>
                    <p className="vd-download-card__meta">{meta}</p>
                    {!selecting ? (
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
                    ) : null}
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
        screenProtectionEnabled={screenProtectionOn}
      />
    </VdPage>
  );
}
