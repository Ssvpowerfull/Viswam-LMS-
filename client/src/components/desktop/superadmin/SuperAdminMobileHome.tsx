import { useState } from "react";
import {
  ShieldCheck,
  Building2,
  LibraryBig,
  Play,
  LineChart,
  ClipboardCheck,
  ArrowRight,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import type { SuperAdminView } from "@/lib/super-admin-views";
import { SUPER_ADMIN_NAV_ITEMS, SUPER_ADMIN_VIEW_META } from "@/lib/super-admin-view-meta";

type QuickTile = {
  id: SuperAdminView;
  label: string;
  icon: LucideIcon;
  ott?: boolean;
};

const QUICK_TILES: QuickTile[] = [
  { id: "admins", label: "School Management", icon: Building2 },
  { id: "exams", label: "Exam management", icon: ClipboardCheck },
  { id: "subjects-and-content", label: "Content studio", icon: LibraryBig },
  { id: "viswam-ott", label: "Viswam OTT", icon: Play, ott: true },
  { id: "analytics", label: "Analytics", icon: LineChart },
];

/**
 * Desktop (.exe) Super Admin home — faithfully mirrors the mobile
 * SuperAdminHomeHub (gradient command center + quick-action tiles + all modules).
 * Reuses the existing dashboard's view navigation.
 */
export function SuperAdminMobileHome({
  onOpenView,
}: {
  onOpenView: (view: SuperAdminView) => void;
}) {
  const [showAll, setShowAll] = useState(false);

  return (
    <div className="vd-content px-4 pb-24 pt-3 sm:px-6">
      {/* Header */}
      <div className="mb-4">
        <span
          className="inline-flex items-center rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wide"
          style={{ background: "var(--m-accent-muted)", color: "var(--m-accent)" }}
        >
          Super Admin
        </span>
        <h1
          className="mt-2 text-[28px] font-extrabold leading-tight tracking-tight"
          style={{ color: "var(--m-text)" }}
        >
          Dashboard
        </h1>
        <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
          Platform overview and shortcuts
        </p>
      </div>

      {/* Hero — command center */}
      <div
        className="mb-4 rounded-3xl p-5"
        style={{
          background: "linear-gradient(135deg, #1A3557 0%, #254A73 55%, #2E5A85 100%)",
        }}
      >
        <div className="flex items-center gap-4">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ background: "rgba(255,255,255,0.12)" }}
          >
            <ShieldCheck className="h-7 w-7" style={{ color: "var(--m-accent)" }} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold text-white">Command center</h2>
            <p className="mt-0.5 text-sm" style={{ color: "rgba(255,255,255,0.78)" }}>
              Schools · Exams · Content · OTT · Analytics
            </p>
          </div>
        </div>
      </div>

      {/* Quick actions */}
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-base font-bold" style={{ color: "var(--m-text)" }}>
          Quick actions
        </h3>
        <button
          type="button"
          onClick={() => setShowAll((v) => !v)}
          className="text-sm font-bold"
          style={{ color: "var(--m-primary)" }}
        >
          {showAll ? "Hide" : "See all"}
        </button>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {QUICK_TILES.map((tile) => {
          const Icon = tile.icon;
          return (
            <button
              key={tile.id}
              type="button"
              onClick={() => onOpenView(tile.id)}
              className="flex min-h-[112px] flex-col items-start rounded-2xl border p-4 text-left transition-transform hover:-translate-y-0.5"
              style={{
                background: "var(--m-surface)",
                borderColor: tile.ott ? "rgba(245,158,11,0.35)" : "var(--m-border)",
              }}
            >
              <div
                className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl"
                style={{
                  background: tile.ott ? "rgba(245,158,11,0.14)" : "rgba(30,123,82,0.12)",
                }}
              >
                <Icon
                  className="h-5 w-5"
                  style={{ color: tile.ott ? "#B8973A" : "#1E7B52" }}
                />
              </div>
              <span className="font-bold leading-snug" style={{ color: "var(--m-text)" }}>
                {tile.label}
              </span>
            </button>
          );
        })}
      </div>

      {/* All modules toggle */}
      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        className="mt-6 flex w-full items-center justify-between rounded-3xl px-5 py-4"
        style={{ background: "var(--m-primary)" }}
      >
        <div className="text-left">
          <div className="text-base font-extrabold text-white">All modules</div>
          <div className="mt-0.5 text-sm" style={{ color: "rgba(255,255,255,0.85)" }}>
            {SUPER_ADMIN_NAV_ITEMS.length} tools · organized by category
          </div>
        </div>
        <div
          className="flex h-10 w-10 items-center justify-center rounded-full"
          style={{ background: "rgba(255,255,255,0.2)" }}
        >
          <ArrowRight className="h-5 w-5 text-white" />
        </div>
      </button>

      {/* Full module list */}
      {showAll && (
        <div className="mt-4 space-y-2">
          {SUPER_ADMIN_NAV_ITEMS.filter((n) => n.id !== "dashboard").map((item) => {
            const Icon = item.icon;
            const meta = SUPER_ADMIN_VIEW_META[item.id];
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenView(item.id)}
                className="flex w-full items-center gap-3 rounded-2xl border p-3.5 text-left transition-transform hover:-translate-y-0.5"
                style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
              >
                <div
                  className="flex h-10 w-10 items-center justify-center rounded-xl"
                  style={{ background: "var(--m-accent-muted)" }}
                >
                  <Icon className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold" style={{ color: "var(--m-text)" }}>
                    {item.label}
                  </div>
                  {meta?.description ? (
                    <div
                      className="truncate text-xs"
                      style={{ color: "var(--m-text-muted)" }}
                    >
                      {meta.description}
                    </div>
                  ) : null}
                </div>
                <ChevronRight className="h-5 w-5" style={{ color: "var(--m-text-muted)" }} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
