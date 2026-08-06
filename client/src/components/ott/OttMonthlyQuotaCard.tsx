import { Button } from "@/components/ui/button";
import { formatOttBytes, quotaUsedPercent, type SchoolOttQuota } from "@/lib/ott/quota-api";
import { HardDrive, RotateCcw } from "lucide-react";
import { cn } from "@/lib/utils";

type Props = {
  quota: SchoolOttQuota | null;
  loading?: boolean;
  /** School admin: read-only. Super admin: can show reset. Teacher: read-only with personal usage. */
  variant?: "admin" | "super-admin" | "teacher";
  onReset?: () => void;
  resetting?: boolean;
};

export function OttMonthlyQuotaCard({
  quota,
  loading,
  variant = "admin",
  onReset,
  resetting,
}: Props) {
  if (loading) {
    return (
      <div className="ott-panel rounded-xl border p-4 text-sm">
        Loading monthly download quota…
      </div>
    );
  }

  if (!quota) {
    return (
      <div className="ott-panel ott-panel--warn rounded-xl border p-4 text-sm">
        Quota data unavailable. Ensure the backend is running and OTT is enabled for this school.
      </div>
    );
  }

  const isSuperAdmin = variant === "super-admin";
  const pct = isSuperAdmin ? 0 : quotaUsedPercent(quota);
  const isAdmin = variant === "admin";
  const isTeacher = variant === "teacher";
  const perUserGB = quota.userMonthlyDownloadGB ?? quota.schoolMonthlyDownloadGB;

  return (
    <div className="ott-panel rounded-xl border p-4 shadow-sm space-y-3">
      <div className="flex items-start gap-3">
        <div className="ott-panel__icon flex h-10 w-10 shrink-0 items-center justify-center rounded-lg">
          <HardDrive className="h-5 w-5" />
        </div>
        <div className="min-w-0 flex-1">
          <h3 className="ott-panel__title text-base font-bold">Monthly download quota</h3>
          <p className="ott-panel__muted text-xs mt-0.5">
            {isSuperAdmin
              ? `Each user gets ${perUserGB} GB/month (set by super admin). Calendar month ${quota.monthKey}.`
              : isTeacher || isAdmin
                ? `You get ${perUserGB} GB/month per user. Set by super admin. Resets each calendar month.`
                : `Calendar month ${quota.monthKey} · Students download in the mobile app only.`}
          </p>
        </div>
      </div>

      {!isSuperAdmin && !quota.canDownloadMore && quota.downloadsEnabled !== false ? (
        <div className="ott-panel--danger rounded-lg border px-3 py-2 text-xs">
          Your download quota for {quota.monthKey} is used. New video downloads are blocked until next
          month or until super admin raises the limit.
        </div>
      ) : null}

      {quota.downloadsEnabled === false ? (
        <div className="ott-panel--warn rounded-lg border px-3 py-2 text-xs">
          Downloads are disabled for your school. Contact your super admin to enable Viswam OTT
          downloads.
        </div>
      ) : null}

      {isSuperAdmin ? (
        <div className="grid gap-2 sm:grid-cols-2 text-sm">
          <div className="ott-stat rounded-lg px-3 py-2 border">
            <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">Per user</p>
            <p className="ott-stat__value font-bold">{perUserGB} GB / month</p>
          </div>
          <div className="ott-stat rounded-lg px-3 py-2 border">
            <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">
              School total this month
            </p>
            <p className="ott-stat__value font-bold">
              {formatOttBytes(quota.schoolAggregateBytesUsed ?? quota.schoolBytesUsed)}
            </p>
          </div>
          {typeof quota.peakQuotaUsedPercent === "number" ? (
            <div className="ott-stat rounded-lg px-3 py-2 border sm:col-span-2">
              <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">
                Peak per-user quota
              </p>
              <p className="ott-stat__value font-bold">
                {quota.peakQuotaUsedPercent}%
                {quota.peakUserBytesUsed != null
                  ? ` · ${formatOttBytes(quota.peakUserBytesUsed)}`
                  : ""}
                {quota.activeDownloadUsers
                  ? ` · ${quota.activeDownloadUsers} active downloader${
                      quota.activeDownloadUsers === 1 ? "" : "s"
                    }`
                  : ""}
              </p>
            </div>
          ) : null}
        </div>
      ) : (
        <>
          <div className="ott-progress h-2.5 w-full overflow-hidden rounded-full">
            <div
              className="ott-progress__bar h-full rounded-full transition-all duration-300"
              style={{ width: `${pct}%` }}
            />
          </div>
          <p className="ott-panel__muted text-xs font-semibold">{pct.toFixed(0)}% of your quota used</p>

          <div className="grid gap-2 sm:grid-cols-3 text-sm">
            <div className="ott-stat rounded-lg px-3 py-2 border">
              <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">Your limit</p>
              <p className="ott-stat__value font-bold">{perUserGB} GB</p>
            </div>
            <div className="ott-stat rounded-lg px-3 py-2 border">
              <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">Downloaded</p>
              <p className="ott-stat__value font-bold">{formatOttBytes(quota.schoolBytesUsed)}</p>
            </div>
            <div className="ott-stat ott-stat--ok rounded-lg px-3 py-2 border">
              <p className="ott-stat__label text-[10px] font-bold uppercase tracking-wide">Remaining</p>
              <p className="ott-stat__value font-bold">{formatOttBytes(quota.schoolBytesRemaining)}</p>
            </div>
          </div>
        </>
      )}

      <p className="ott-panel__muted text-xs">
        Downloads: {quota.downloadsEnabled === false ? "Disabled" : "Enabled"} ·{" "}
        {isSuperAdmin
          ? "Each student, teacher, and admin has their own monthly GB allowance"
          : "Per-user quota — your downloads do not use other users' allowance"}
      </p>

      {variant === "super-admin" && onReset ? (
        <Button
          type="button"
          variant="destructive"
          size="sm"
          className="w-full sm:w-auto"
          disabled={resetting}
          onClick={onReset}
        >
          <RotateCcw className="h-4 w-4 mr-2" />
          {resetting ? "Resetting…" : "Reset all school downloads for this month"}
        </Button>
      ) : null}

      {isAdmin ? (
        <p className={cn("ott-panel__muted text-xs border-t pt-2")}>
          To change the per-user GB limit or reset usage, contact your platform super admin (Viswam OTT →
          School access).
        </p>
      ) : isTeacher ? (
        <p className={cn("ott-panel__muted text-xs border-t pt-2")}>
          Super admin sets how many GB each user gets per month. When your quota is full, new downloads
          are blocked until next month.
        </p>
      ) : null}
    </div>
  );
}
