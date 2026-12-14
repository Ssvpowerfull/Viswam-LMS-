import { cn } from "@/lib/utils";
import type { SuperAdminView } from "@/lib/super-admin-views";
import { SUPER_ADMIN_VIEW_META } from "@/lib/super-admin-view-meta";
import { PRODUCT_NAME } from "@/lib/brand";

type SuperAdminTopBarProps = {
  currentView: SuperAdminView;
  userName?: string;
  className?: string;
};

export function SuperAdminTopBar({ currentView, userName, className }: SuperAdminTopBarProps) {
  const meta = SUPER_ADMIN_VIEW_META[currentView];
  const ViewIcon = meta?.icon;

  return (
    <div
      className={cn(
        "mb-5 hidden items-center justify-between gap-4 rounded-2xl border border-slate-200/70 bg-white/80 px-4 py-3 shadow-sm backdrop-blur-md lg:flex",
        className,
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {ViewIcon ? (
          <div className="sa-premium-icon-ring h-10 w-10">
            <ViewIcon className="h-4 w-4 text-[var(--brand-emerald-strong)]" />
          </div>
        ) : null}
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-slate-900">{meta?.title ?? "Super Admin"}</p>
          <p className="truncate text-xs text-slate-500">{PRODUCT_NAME}</p>
        </div>
      </div>

      {/* the decorative search box and bell did nothing, so they are gone (HUI-057) */}
      <div className="flex items-center gap-2">
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-1.5">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--brand-navy)] text-xs font-bold text-white">
            {(userName || "SA").slice(0, 2).toUpperCase()}
          </div>
          <div className="hidden xl:block">
            <p className="text-xs font-semibold text-slate-900">{userName || "Super Admin"}</p>
            <p className="text-[11px] text-slate-600">Platform owner</p>
          </div>
        </div>
      </div>
    </div>
  );
}
