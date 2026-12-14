import { LoadError } from "@/components/LoadError";
import { loadErrorMessage } from "@/lib/http-error";
import { useCallback, useEffect, useState } from "react";
import { Check, Inbox, Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import {
  approveSuperAdminOttQuotaResetRequest,
  fetchSuperAdminOttQuotaResetRequests,
  rejectSuperAdminOttQuotaResetRequest,
  type OttQuotaResetRequest,
} from "@/lib/ott/quota-api";
import { useToast } from "@/hooks/use-toast";
import {
  SuperAdminInnerPage,
  SuperAdminToolbar,
  SuperAdminEmptyState,
  SA_BTN_OUTLINE,
  SA_BTN_PRIMARY,
} from "@/components/super-admin/premium";

type StatusFilter = "pending" | "approved" | "rejected" | "all";

function statusBadge(status: OttQuotaResetRequest["status"]) {
  if (status === "pending") return <Badge variant="secondary">Pending</Badge>;
  if (status === "approved") return <Badge className="bg-emerald-600 hover:bg-emerald-600">Approved</Badge>;
  return <Badge variant="destructive">Rejected</Badge>;
}

function formatWhen(iso?: string | null) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return "—";
  }
}

export default function SuperAdminQuotaRequests() {
  const { toast } = useToast();
  const [status, setStatus] = useState<StatusFilter>("pending");
  const [loading, setLoading] = useState(true);
  const [actingId, setActingId] = useState<string | null>(null);
  const [rejectId, setRejectId] = useState<string | null>(null);
  const [rejectNote, setRejectNote] = useState("");
  const [rows, setRows] = useState<OttQuotaResetRequest[]>([]);

  const [loadError, setLoadError] = useState("");
  const load = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      setRows(await fetchSuperAdminOttQuotaResetRequests(status));
    } catch (err) {
      setRows([]);
      setLoadError(loadErrorMessage(err, "quota requests"));
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    void load();
  }, [load]);

  const approve = async (id: string) => {
    setActingId(id);
    const res = await approveSuperAdminOttQuotaResetRequest(id);
    setActingId(null);
    if (res.ok) {
      toast({ title: "Quota reset approved", description: res.message });
      void load();
    } else {
      toast({ title: "Approve failed", description: res.message, variant: "destructive" });
    }
  };

  const reject = async () => {
    if (!rejectId) return;
    setActingId(rejectId);
    const res = await rejectSuperAdminOttQuotaResetRequest(rejectId, rejectNote);
    setActingId(null);
    setRejectId(null);
    setRejectNote("");
    if (res.ok) {
      toast({ title: "Request rejected" });
      void load();
    } else {
      toast({ title: "Reject failed", description: res.message, variant: "destructive" });
    }
  };

  return (
    <SuperAdminInnerPage
      toolbar={
        <SuperAdminToolbar>
          <div className="flex flex-wrap gap-2">
            {(["pending", "approved", "rejected", "all"] as StatusFilter[]).map((s) => (
              <Button
                key={s}
                type="button"
                size="sm"
                variant={status === s ? "default" : "outline"}
                className="rounded-xl capitalize"
                onClick={() => setStatus(s)}
              >
                {s}
              </Button>
            ))}
          </div>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={SA_BTN_OUTLINE}
            onClick={() => void load()}
            disabled={loading}
          >
            <RefreshCw className={`mr-2 h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </SuperAdminToolbar>
      }
    >
      {loading ? (
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white p-8 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" />
          Loading requests…
        </div>
      ) : loadError ? (
        <LoadError message={loadError} onRetry={() => void load()} />
      ) : rows.length === 0 ? (
        <SuperAdminEmptyState
          icon={Inbox}
          title="No requests"
          description={
            status === "pending"
              ? "No schools are waiting for a quota reset right now."
              : `No ${status === "all" ? "" : status} requests found.`
          }
        />
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <div
              key={row._id}
              className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-bold text-slate-900">{row.schoolName || "School"}</p>
                  <p className="text-sm text-slate-600">
                    Month {row.monthKey} · requested by {row.requestedByName || row.requestedByEmail || row.requestedByRole}
                    {row.requestedByRole ? ` (${row.requestedByRole})` : ""}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{formatWhen(row.createdAt)}</p>
                </div>
                {statusBadge(row.status)}
              </div>

              {row.message ? (
                <p className="text-sm text-slate-700 rounded-lg bg-slate-50 border border-slate-100 p-3">
                  {row.message}
                </p>
              ) : null}

              {row.status === "rejected" && row.reviewNote ? (
                <p className="text-xs text-red-700">Note: {row.reviewNote}</p>
              ) : null}

              {row.status === "pending" ? (
                rejectId === row._id ? (
                  <div className="space-y-2 border-t border-slate-100 pt-3">
                    <Textarea
                      value={rejectNote}
                      onChange={(e) => setRejectNote(e.target.value)}
                      placeholder="Optional note for the school (visible on rejection)"
                      rows={2}
                    />
                    <div className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={actingId === row._id}
                        onClick={() => void reject()}
                      >
                        Confirm reject
                      </Button>
                      <Button type="button" size="sm" variant="outline" onClick={() => setRejectId(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : (
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
                    <Button
                      type="button"
                      size="sm"
                      className={SA_BTN_PRIMARY}
                      disabled={actingId === row._id}
                      onClick={() => void approve(row._id)}
                    >
                      {actingId === row._id ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Check className="mr-2 h-4 w-4" />
                      )}
                      Approve & reset quota
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={actingId === row._id}
                      onClick={() => setRejectId(row._id)}
                    >
                      <X className="mr-2 h-4 w-4" />
                      Reject
                    </Button>
                  </div>
                )
              ) : null}
            </div>
          ))}
        </div>
      )}

      <p className="text-xs text-slate-500">
        Approving clears server-side OTT download counts for that school for the requested month. You can also reset any school immediately from School Management without a request.
      </p>
    </SuperAdminInnerPage>
  );
}
