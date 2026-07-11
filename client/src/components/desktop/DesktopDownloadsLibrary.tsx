import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import { Download, Film, Play, RefreshCw, Search, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { OttOfflinePlayerModal } from "@/components/ott/OttOfflinePlayerModal";
import { OttActiveDownloadsBanner } from "@/components/ott/OttActiveDownloadsBanner";
import { TeacherScopeFilters } from "@/components/teacher/TeacherScopeFilters";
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

type SortKey = "newest" | "oldest" | "title-asc" | "title-desc" | "size-desc" | "size-asc";

type Props = {
  role: OttOfflineRole;
  browseOttHref: string;
};

function sortDownloads(files: DesktopOfflineOttFile[], sortBy: SortKey): DesktopOfflineOttFile[] {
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
  const [location] = useLocation();
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [files, setFiles] = useState<DesktopOfflineOttFile[]>([]);
  const [serverDownloadCount, setServerDownloadCount] = useState(0);
  const [offlineScope, setOfflineScope] = useState(() => getResolvedDesktopOttScope(role));
  const [downloadProgress, setDownloadProgress] = useState<Record<string, number>>({});
  const [query, setQuery] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("newest");
  const [filterProduct, setFilterProduct] = useState("all");
  const [filterClass, setFilterClass] = useState("all");
  const [filterSubject, setFilterSubject] = useState("all");
  const [player, setPlayer] = useState<{ title: string; url: string } | null>(null);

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
      setFiles(rows);
      if (role === "teacher") {
        const server = await fetchTeacherOttDownloads();
        setServerDownloadCount(server.length);
      } else if (role === "admin") {
        const server = await fetchAdminOttDownloads();
        setServerDownloadCount(server.length);
      } else {
        setServerDownloadCount(0);
      }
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
    return subscribeDesktopOttProgress(({ contentId, percent }) => {
      setDownloadProgress((prev) => ({ ...prev, [contentId]: percent }));
      if (percent >= 100) {
        window.setTimeout(() => {
          setDownloadProgress((prev) => {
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
      return { id, title: file?.title || "Video", percent };
    });
  }, [downloadProgress, files]);

  const cancelActiveDownload = useCallback((contentId: string) => {
    void cancelDesktopOttDownload(contentId, role);
    setDownloadProgress((prev) => {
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

  const productScope = useMemo(
    () => ({
      teacherId: "",
      products: productOptions.map((code) => ({
        productCode: code,
        productName: code,
        structureType: "class_based" as const,
        slots: [],
      })),
    }),
    [productOptions],
  );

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
    setPlayer({ title: item.title, url });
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
    return (
      <div className="flex min-h-[50vh] items-center justify-center text-slate-500">
        Loading your downloads…
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-6 pb-28 space-y-4">
      <div className="flex items-center gap-3">
        <Download className="h-7 w-7 text-emerald-700" />
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-slate-900">My downloads</h1>
          <p className="text-sm text-slate-600">
            Saved on this device — play anytime without Wi‑Fi.
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="icon"
          className="shrink-0"
          disabled={refreshing}
          onClick={() => void load({ silent: true })}
          aria-label="Refresh downloads"
        >
          <RefreshCw className={cn("h-4 w-4", refreshing && "animate-spin")} />
        </Button>
      </div>

      {activeDownloads.length > 0 ? (
        <OttActiveDownloadsBanner items={activeDownloads} onCancel={cancelActiveDownload} />
      ) : null}

      {files.length > 0 ? (
        <p className="text-xs font-semibold text-slate-500">
          {files.length} video{files.length === 1 ? "" : "s"}
          {totalBytes > 0 ? ` · ${formatDesktopOttBytes(totalBytes)} on device` : ""}
        </p>
      ) : null}

      {files.length > 0 ? (
        <>
          <TeacherScopeFilters
            productScope={productScope}
            selectedProduct={filterProduct}
            selectedClass={filterClass}
            selectedSubject={filterSubject}
            classOptions={classOptions}
            subjectOptions={subjectOptions}
            onProductChange={setFilterProduct}
            onClassChange={setFilterClass}
            onSubjectChange={setFilterSubject}
            compact
          />

          <div className="rounded-2xl border border-slate-200/80 bg-white p-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
              Sort by
            </p>
            <div className="flex flex-wrap gap-2">
              {(
                [
                  ["newest", "Newest"],
                  ["oldest", "Oldest"],
                  ["title-asc", "A → Z"],
                  ["title-desc", "Z → A"],
                  ["size-desc", "Largest"],
                  ["size-asc", "Smallest"],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  className={cn(
                    "inline-flex shrink-0 items-center rounded-full border px-3.5 py-1.5 text-sm font-medium transition-all",
                    sortBy === key
                      ? "border-transparent bg-gradient-to-r from-emerald-600 to-teal-600 text-white shadow-md"
                      : "border-slate-200/90 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50/60",
                  )}
                  onClick={() => setSortBy(key)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative">
            <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <Input
              className="pl-9"
              placeholder="Search downloads"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
        </>
      ) : null}
      {filtered.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-16 text-center">
          <Film className="h-12 w-12 text-slate-300" />
          <h2 className="text-lg font-bold text-slate-800">
            {files.length === 0 ? "No downloads yet" : "No matching downloads"}
          </h2>
          <p className="max-w-sm text-sm text-slate-600">
            {files.length === 0
              ? serverDownloadCount > 0
                ? `Your account shows ${serverDownloadCount} download${serverDownloadCount === 1 ? "" : "s"} this month, but no video files are on this device yet. Open My Programs, tap a video, and choose Download again.`
                : "Open My Programs, tap Download on a video, and it will appear here for offline viewing."
              : "Try clearing your filters or search."}
          </p>
          {files.length === 0 ? (
            <Button asChild className="bg-emerald-700 hover:bg-emerald-800">
              <a href={browseOttHref}>Browse classes</a>
            </Button>
          ) : null}
        </div>
      ) : (
        <ul className="space-y-3">
          {filtered.map((item) => {
            const savedOn = formatDownloadedAt(item.downloadedAt);
            return (
              <li
                key={item.contentId}
                className="flex gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm"
              >
                <button
                  type="button"
                  className="flex h-20 w-20 shrink-0 items-center justify-center rounded-xl bg-slate-100"
                  onClick={() => void playFile(item)}
                  aria-label={`Play ${item.title}`}
                >
                  <Play className="h-9 w-9 text-emerald-700" />
                </button>
                <div className="min-w-0 flex-1 space-y-2">
                  <p className="font-bold text-slate-900 line-clamp-2">{item.title}</p>
                  <p className="text-xs text-slate-500">
                    {item.bytes ? formatDesktopOttBytes(item.bytes) : "Saved locally"}
                    {savedOn ? ` · ${savedOn}` : ""}
                    {item.subjectName ? ` · ${item.subjectName}` : ""}
                    {item.classNumber ? ` · Class ${item.classNumber}` : ""}
                  </p>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" className="h-8 gap-1 bg-emerald-700 hover:bg-emerald-800" onClick={() => void playFile(item)}>
                      <Play className="h-3.5 w-3.5" />
                      Play
                    </Button>
                    <Button
                      size="icon"
                      variant="outline"
                      className="h-8 w-8 border-red-200 text-red-600 hover:bg-red-50"
                      onClick={() => void deleteFile(item)}
                      aria-label={`Delete ${item.title}`}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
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
      />
    </div>
  );
}
