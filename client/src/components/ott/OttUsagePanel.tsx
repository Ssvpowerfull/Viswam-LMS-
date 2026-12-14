import { useEffect, useState } from "react";
import { Download, Eye, Loader2 } from "lucide-react";
import {
  fetchAdminSchoolUsersOttUsage,
  fetchOttUsage,
  formatOttBytes,
  type OttUsageReport,
  type SchoolUserOttUsageRow,
} from "@/lib/ott/quota-api";

type Props = {
  audience: "student" | "teacher" | "admin";
  /** School admin: show all users in the school */
  showSchoolUsers?: boolean;
  compact?: boolean;
  /** Bump after stream/download to reload usage tables. */
  refreshKey?: number;
};

function formatDate(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleDateString(undefined, {
      day: "numeric",
      month: "short",
      year: "numeric",
    });
  } catch {
    return "—";
  }
}

function StreamLimitText({
  viewsUsed,
  maxViews,
}: {
  viewsUsed: number;
  maxViews: number | null;
}) {
  if (maxViews == null) {
    return <span>{viewsUsed} views (unlimited)</span>;
  }
  return (
    <span>
      {viewsUsed} / {maxViews} views
      {viewsUsed >= maxViews ? " · Limit reached" : ""}
    </span>
  );
}

export function OttUsagePanel({
  audience,
  showSchoolUsers = false,
  compact = false,
  refreshKey = 0,
}: Props) {
  const [loading, setLoading] = useState(true);
  const [usage, setUsage] = useState<OttUsageReport | null>(null);
  const [schoolUsers, setSchoolUsers] = useState<SchoolUserOttUsageRow[]>([]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      setLoading(true);
      const [report, school] = await Promise.all([
        fetchOttUsage(audience),
        showSchoolUsers && audience === "admin" ? fetchAdminSchoolUsersOttUsage() : Promise.resolve(null),
      ]);
      if (cancelled) return;
      setUsage(report);
      setSchoolUsers(school?.users || []);
      setLoading(false);
    })();
    return () => {
      cancelled = true;
    };
  }, [audience, showSchoolUsers, refreshKey]);

  if (loading) {
    return (
      <div className="ott-panel flex items-center gap-2 rounded-xl border p-4 text-sm">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your OTT usage…
      </div>
    );
  }

  if (!usage) {
    return (
      <div className="ott-panel ott-panel--warn rounded-xl border p-4 text-sm">
        Usage data unavailable. Pull to refresh or try again later.
      </div>
    );
  }

  // quota can be null (none configured): say so instead of inventing "0 GB" (HUI-048)
  const perUserGB = usage.quota?.userMonthlyDownloadGB ?? usage.quota?.schoolMonthlyDownloadGB ?? null;

  return (
    <div
      className={`ott-panel space-y-4 ${compact ? "ott-panel--compact" : "rounded-xl border p-4 shadow-sm"}`}
    >
      <div>
        <h3 className="ott-panel__title text-base font-bold">Your data usage</h3>
        <p className="ott-panel__muted text-xs mt-0.5">
          Month {usage.downloads.monthKey} ·{" "}
          {perUserGB != null ? `${perUserGB} GB/month limit per user` : "No download limit set"}
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-sm">
        <div className="ott-stat rounded-lg px-3 py-2 border">
          <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">Downloaded this month</p>
          <p className="ott-stat__value font-bold">{formatOttBytes(usage.downloads.monthBytes)}</p>
          <p className="ott-stat__hint text-[10px]">{usage.downloads.monthCount} video(s)</p>
        </div>
        <div className="ott-stat rounded-lg px-3 py-2 border">
          <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">All-time downloads</p>
          <p className="ott-stat__value font-bold">{formatOttBytes(usage.downloads.allTimeBytes)}</p>
          <p className="ott-stat__hint text-[10px]">{usage.downloads.count} video(s)</p>
        </div>
        <div className="ott-stat ott-stat--sky rounded-lg px-3 py-2 border">
          <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">Stream views (total)</p>
          <p className="ott-stat__value font-bold">{usage.streams.totalViews}</p>
          <p className="ott-stat__hint text-[10px]">{usage.streams.count} video(s)</p>
        </div>
        <div className="ott-stat ott-stat--sky rounded-lg px-3 py-2 border">
          <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">Stream limit / video</p>
          <p className="ott-stat__value font-bold">
            {usage.streams.maxViewsPerVideo != null
              ? `${usage.streams.maxViewsPerVideo} views`
              : "Unlimited"}
          </p>
        </div>
      </div>

      {usage.downloads.items.length > 0 ? (
        <div>
          <h4 className="ott-panel__subtitle text-sm font-semibold flex items-center gap-2 mb-2">
            <Download className="h-4 w-4" />
            Downloads by video
          </h4>
          <div className="ott-table-wrap overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th className="text-left p-2 font-semibold">Video</th>
                  <th className="text-right p-2 font-semibold">Size</th>
                  <th className="text-right p-2 font-semibold">Month</th>
                  <th className="text-right p-2 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody>
                {usage.downloads.items.map((row) => (
                  <tr key={`dl-${row.contentId}-${row.downloadedAt}`}>
                    <td className="p-2">{row.title}</td>
                    <td className="p-2 text-right">{formatOttBytes(row.bytes)}</td>
                    <td className="p-2 text-right ott-panel__muted">{row.monthKey}</td>
                    <td className="p-2 text-right ott-panel__muted">{formatDate(row.downloadedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {usage.streams.items.length > 0 ? (
        <div>
          <h4 className="ott-panel__subtitle text-sm font-semibold flex items-center gap-2 mb-2">
            <Eye className="h-4 w-4" />
            Streams by video
          </h4>
          <div className="ott-table-wrap overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th className="text-left p-2 font-semibold">Video</th>
                  <th className="text-right p-2 font-semibold">Views</th>
                  <th className="text-right p-2 font-semibold">Limit</th>
                  <th className="text-right p-2 font-semibold">Last watched</th>
                </tr>
              </thead>
              <tbody>
                {usage.streams.items.map((row) => (
                  <tr key={`st-${row.contentId}`}>
                    <td className="p-2">{row.title}</td>
                    <td className="p-2 text-right">
                      <StreamLimitText viewsUsed={row.viewsUsed} maxViews={row.maxViews} />
                    </td>
                    <td className="p-2 text-right ott-panel__muted">
                      {row.maxViews != null ? row.maxViews : "∞"}
                    </td>
                    <td className="p-2 text-right ott-panel__muted">{formatDate(row.lastViewedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {usage.downloads.items.length === 0 && usage.streams.items.length === 0 ? (
        <p className="ott-panel__muted text-sm">No downloads or streams recorded yet for your account.</p>
      ) : null}

      {showSchoolUsers && schoolUsers.length > 0 ? (
        <div className="border-t pt-4" style={{ borderColor: "var(--ott-panel-border, #e2e8f0)" }}>
          <h4 className="ott-panel__subtitle text-sm font-semibold mb-2">All users in your school</h4>
          <div className="ott-table-wrap overflow-x-auto rounded-lg border">
            <table className="w-full text-xs">
              <thead>
                <tr>
                  <th className="text-left p-2 font-semibold">User</th>
                  <th className="text-left p-2 font-semibold">Role</th>
                  <th className="text-right p-2 font-semibold">This month</th>
                  <th className="text-right p-2 font-semibold">All-time DL</th>
                  <th className="text-right p-2 font-semibold">Stream views</th>
                </tr>
              </thead>
              <tbody>
                {schoolUsers.map((row) => (
                  <tr key={row.userId}>
                    <td className="p-2">{row.name}</td>
                    <td className="p-2 capitalize ott-panel__muted">{row.role === "admin" ? "School login" : row.role}</td>
                    <td className="p-2 text-right">
                      {formatOttBytes(row.monthBytes)} ({row.monthDownloadCount})
                    </td>
                    <td className="p-2 text-right">
                      {formatOttBytes(row.allTimeBytes)} ({row.allTimeDownloadCount})
                    </td>
                    <td className="p-2 text-right">
                      {row.totalStreamViews} ({row.videosStreamed} videos)
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}
    </div>
  );
}
