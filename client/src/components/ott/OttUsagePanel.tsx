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
      {viewsUsed >= maxViews ? " · limit reached" : ""}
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
      <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading your OTT usage…
      </div>
    );
  }

  if (!usage) {
    return (
      <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
        Usage data unavailable. Pull to refresh or try again later.
      </div>
    );
  }

  const perUserGB = usage.quota?.userMonthlyDownloadGB ?? usage.quota?.schoolMonthlyDownloadGB ?? 0;

  return (
    <div className={`space-y-4 ${compact ? "" : "rounded-xl border border-[#E0D9CE] bg-white p-4 shadow-sm"}`}>
      <div>
        <h3 className="text-base font-bold text-[#1A3557]">Your data usage</h3>
        <p className="text-xs text-slate-600 mt-0.5">
          Month {usage.downloads.monthKey} · {perUserGB} GB/month limit per user
        </p>
      </div>

      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4 text-sm">
        <div className="rounded-lg bg-[#F8F6F1] px-3 py-2 border border-[#E0D9CE]">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Downloaded this month</p>
          <p className="font-bold text-[#1A3557]">{formatOttBytes(usage.downloads.monthBytes)}</p>
          <p className="text-[10px] text-slate-500">{usage.downloads.monthCount} video(s)</p>
        </div>
        <div className="rounded-lg bg-[#F8F6F1] px-3 py-2 border border-[#E0D9CE]">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">All-time downloads</p>
          <p className="font-bold text-[#1A3557]">{formatOttBytes(usage.downloads.allTimeBytes)}</p>
          <p className="text-[10px] text-slate-500">{usage.downloads.count} video(s)</p>
        </div>
        <div className="rounded-lg bg-sky-50 px-3 py-2 border border-sky-200">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Stream views (total)</p>
          <p className="font-bold text-sky-900">{usage.streams.totalViews}</p>
          <p className="text-[10px] text-slate-500">{usage.streams.count} video(s)</p>
        </div>
        <div className="rounded-lg bg-sky-50 px-3 py-2 border border-sky-200">
          <p className="text-[10px] font-bold uppercase tracking-wide text-slate-500">Stream limit / video</p>
          <p className="font-bold text-sky-900">
            {usage.streams.maxViewsPerVideo != null
              ? `${usage.streams.maxViewsPerVideo} views`
              : "Unlimited"}
          </p>
        </div>
      </div>

      {usage.downloads.items.length > 0 ? (
        <div>
          <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-2 mb-2">
            <Download className="h-4 w-4" />
            Downloads by video
          </h4>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="text-left p-2 font-semibold">Video</th>
                  <th className="text-right p-2 font-semibold">Size</th>
                  <th className="text-right p-2 font-semibold">Month</th>
                  <th className="text-right p-2 font-semibold">Date</th>
                </tr>
              </thead>
              <tbody>
                {usage.downloads.items.map((row) => (
                  <tr key={`dl-${row.contentId}-${row.downloadedAt}`} className="border-t border-slate-100">
                    <td className="p-2 text-slate-900">{row.title}</td>
                    <td className="p-2 text-right text-slate-700">{formatOttBytes(row.bytes)}</td>
                    <td className="p-2 text-right text-slate-500">{row.monthKey}</td>
                    <td className="p-2 text-right text-slate-500">{formatDate(row.downloadedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {usage.streams.items.length > 0 ? (
        <div>
          <h4 className="text-sm font-semibold text-slate-800 flex items-center gap-2 mb-2">
            <Eye className="h-4 w-4" />
            Streams by video
          </h4>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600">
                <tr>
                  <th className="text-left p-2 font-semibold">Video</th>
                  <th className="text-right p-2 font-semibold">Views</th>
                  <th className="text-right p-2 font-semibold">Limit</th>
                  <th className="text-right p-2 font-semibold">Last watched</th>
                </tr>
              </thead>
              <tbody>
                {usage.streams.items.map((row) => (
                  <tr key={`st-${row.contentId}`} className="border-t border-slate-100">
                    <td className="p-2 text-slate-900">{row.title}</td>
                    <td className="p-2 text-right text-slate-700">
                      <StreamLimitText viewsUsed={row.viewsUsed} maxViews={row.maxViews} />
                    </td>
                    <td className="p-2 text-right text-slate-500">
                      {row.maxViews != null ? row.maxViews : "∞"}
                    </td>
                    <td className="p-2 text-right text-slate-500">{formatDate(row.lastViewedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : null}

      {usage.downloads.items.length === 0 && usage.streams.items.length === 0 ? (
        <p className="text-sm text-slate-500">No downloads or streams recorded yet for your account.</p>
      ) : null}

      {showSchoolUsers && schoolUsers.length > 0 ? (
        <div className="border-t border-slate-200 pt-4">
          <h4 className="text-sm font-semibold text-slate-800 mb-2">All users in your school</h4>
          <div className="overflow-x-auto rounded-lg border border-slate-200">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 text-slate-600">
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
                  <tr key={row.userId} className="border-t border-slate-100">
                    <td className="p-2 text-slate-900">{row.name}</td>
                    <td className="p-2 text-slate-600 capitalize">{row.role}</td>
                    <td className="p-2 text-right text-slate-700">
                      {formatOttBytes(row.monthBytes)} ({row.monthDownloadCount})
                    </td>
                    <td className="p-2 text-right text-slate-700">
                      {formatOttBytes(row.allTimeBytes)} ({row.allTimeDownloadCount})
                    </td>
                    <td className="p-2 text-right text-slate-700">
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
