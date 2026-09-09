import { useEffect, useMemo, useState } from "react";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { fetchSchoolOttUserDetail, type SchoolOttUserDetail } from "@/lib/super-admin/ott-user-detail";

type Filter = "all" | "downloaded" | "streamed" | "not-started";
const when = (value: string | null) => value ? new Date(value).toLocaleString() : "—";
const percentage = (value: number | null) => value === null ? "—" : `${value}%`;

export function OttUserDetailDialog({ schoolId, userId, login, onClose }: {
  schoolId: string; userId: string; login: string; onClose: () => void;
}) {
  const [detail, setDetail] = useState<SchoolOttUserDetail | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  useEffect(() => {
    let cancelled = false;
    setDetail(null);
    setError("");
    fetchSchoolOttUserDetail(schoolId, userId).then((result) => {
      if (!cancelled) setDetail(result);
    }).catch((reason) => {
      if (!cancelled) setError(reason instanceof Error ? reason.message : "Could not load login details.");
    });
    return () => { cancelled = true; };
  }, [schoolId, userId, attempt]);
  const videos = useMemo(() => (detail?.videos || []).filter((video) => {
    if (filter === "downloaded" && !video.downloaded && video.downloadProgressPercent === null) return false;
    if (filter === "streamed" && video.streamViews === 0 && video.streamProgressPercent === null) return false;
    if (filter === "not-started" && (!video.hasAccess || video.watched)) return false;
    return video.title.toLowerCase().includes(query.trim().toLowerCase());
  }), [detail, query, filter]);
  const summary = detail?.summary;

  return <Dialog open onOpenChange={(open) => { if (!open) onClose(); }}>
    <DialogContent className="max-w-6xl sm:max-w-6xl lg:max-w-6xl">
      <DialogHeader>
        <DialogTitle>Login details · {detail?.user.username || login}</DialogTitle>
        <DialogDescription>
          {detail ? `${detail.user.name} · ${detail.user.role === "admin" ? "School login" : detail.user.role === "teacher" ? "Teacher" : "Student"} · ` : ""}
          All-time viewing and downloads · Current video access
        </DialogDescription>
      </DialogHeader>
      {error ? <div role="alert" className="space-y-3 py-8 text-center">
        <p>{error}</p>
        <button type="button" className="rounded-lg border px-4 py-2 font-semibold" onClick={() => setAttempt((value) => value + 1)}>Retry</button>
      </div> : !detail || !summary ? <p role="status" className="py-12 text-center">Loading login details…</p> : <>
        <p className="text-xs text-muted-foreground">Last login: {when(detail.user.lastLoginAt)}</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <Metric label="Videos downloaded" value={String(summary.downloadedVideos)} hint="Distinct videos · all-time" />
          <Metric label="Videos watched" value={`${summary.watchedVideos} / ${summary.accessibleVideos}`} hint={`${summary.progressPercent}% of currently accessible videos · includes partially watched`} />
          <Metric label="Videos completed" value={`${summary.completedVideos} / ${summary.accessibleVideos}`} hint={`${summary.completionPercent}% completed · ${summary.notStartedVideos} not started`} />
        </div>
        <div role="progressbar" aria-label="Accessible videos watched" aria-valuenow={summary.progressPercent} aria-valuemin={0} aria-valuemax={100} className="h-2 overflow-hidden rounded-full bg-slate-100">
          <div className="h-full bg-sky-500" style={{ width: `${summary.progressPercent}%` }} />
        </div>
        {!summary.accessibleVideos && <p className="text-sm text-muted-foreground">This login currently has no accessible videos. Any recorded activity is shown below.</p>}
        <div className="flex flex-wrap items-center gap-2">
          <input aria-label="Search videos" placeholder="Search videos…" value={query} onChange={(event) => setQuery(event.target.value)} className="min-w-48 flex-1 rounded-lg border bg-transparent px-3 py-2 text-sm" />
          {([['all', 'All videos'], ['downloaded', 'Downloaded'], ['streamed', 'Streamed'], ['not-started', 'Not started']] as const).map(([key, label]) => <button
            type="button" key={key} aria-pressed={filter === key} onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-2 text-sm ${filter === key ? "border-sky-600 bg-sky-50 font-semibold text-sky-800" : ""}`}
          >{label}</button>)}
        </div>
        <p className="text-xs text-muted-foreground">Showing {videos.length} videos. Older viewing records may have only an overall percentage; — means a separate percentage was not recorded.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead><tr className="border-b text-xs text-muted-foreground">
              <th className="p-2">Video</th><th className="p-2">Download</th><th className="p-2">Stream views</th><th className="p-2">Overall watched</th><th className="p-2">Streaming watched</th><th className="p-2">Downloaded watched</th><th className="p-2">Progress</th>
            </tr></thead>
            <tbody>{videos.map((video) => <tr key={video.contentId} className="border-b align-top">
              <td className="max-w-sm p-2"><div className="font-semibold">{video.title}</div>
                {!video.hasAccess && <div className="text-xs text-amber-700">No longer in current access</div>}
                {video.lastWatchedAt && <div className="mt-1 text-xs text-muted-foreground">Last watched: {when(video.lastWatchedAt)}</div>}
              </td>
              <td className="p-2">{video.downloaded ? "Downloaded" : "—"}{video.downloadedAt && <div className="text-xs text-muted-foreground">{when(video.downloadedAt)}</div>}</td>
              <td className="p-2">{video.streamViews}</td>
              <td className="p-2 font-semibold">{video.progressPercent}%</td>
              <td className="p-2">{percentage(video.streamProgressPercent)}</td>
              <td className="p-2">{percentage(video.downloadProgressPercent)}</td>
              <td className="p-2">{video.completed ? "Completed" : video.watched ? "In progress" : "Not started"}</td>
            </tr>)}</tbody>
          </table>
          {!videos.length && <p className="py-10 text-center text-sm text-muted-foreground">No videos match this view.</p>}
        </div>
      </>}
    </DialogContent>
  </Dialog>;
}

function Metric({ label, value, hint }: { label: string; value: string; hint: string }) {
  return <div className="rounded-xl border p-4">
    <div className="text-xs text-muted-foreground">{label}</div>
    <div className="my-1 text-2xl font-bold">{value}</div>
    <div className="text-xs text-muted-foreground">{hint}</div>
  </div>;
}
