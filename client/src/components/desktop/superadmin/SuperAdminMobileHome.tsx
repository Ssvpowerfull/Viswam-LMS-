import { useMemo, useState } from "react";
import {
  ShieldCheck,
  Building2,
  LibraryBig,
  Play,
  LineChart,
  ClipboardCheck,
  Sparkles,
  ArrowRight,
  ChevronRight,
  type LucideIcon,
} from "lucide-react";
import type { SuperAdminView } from "@/lib/super-admin-views";
import { SUPER_ADMIN_NAV_ITEMS, SUPER_ADMIN_VIEW_META } from "@/lib/super-admin-view-meta";
import {
  superAdminCanAccessModule,
  type SuperAdminAccessUser,
} from "@/lib/super-admin-access";
import { getUser } from "@/lib/auth-utils";

type QuickTile = {
  id: SuperAdminView;
  label: string;
  icon: LucideIcon;
  ott?: boolean;
  ai?: boolean;
};

const QUICK_TILES: QuickTile[] = [
  { id: "ai-content-studio", label: "AI Content Studio", icon: Sparkles, ai: true },
  { id: "admins", label: "School Management", icon: Building2 },
  { id: "exams", label: "Exam management", icon: ClipboardCheck },
  { id: "subjects-and-content", label: "Content studio", icon: LibraryBig },
  { id: "viswam-ott", label: "Viswam OTT", icon: Play, ott: true },
  { id: "viswam-ott-access", label: "OTT school access", icon: ShieldCheck },
  { id: "analytics", label: "Analytics", icon: LineChart },
];

/**
 * Desktop (.exe) Super Admin home — mirrors mobile SuperAdminHomeHub.
 */
export function SuperAdminMobileHome({
  onOpenView,
  accessUser,
}: {
  onOpenView: (view: SuperAdminView) => void;
  accessUser?: SuperAdminAccessUser;
}) {
  const [showAll, setShowAll] = useState(false);
  const user = accessUser ?? (getUser() as SuperAdminAccessUser);
  const quickTiles = useMemo(
    () => QUICK_TILES.filter((t) => superAdminCanAccessModule(user, t.id)),
    [user],
  );
  const allModules = useMemo(
    () =>
      SUPER_ADMIN_NAV_ITEMS.filter(
        (n) => n.id !== "dashboard" && superAdminCanAccessModule(user, n.id),
      ),
    [user],
  );
  const showAiFeatured = superAdminCanAccessModule(user, "ai-content-studio");

  return (
    <div className="vd-content px-4 pb-24 pt-3 sm:px-6">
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
              Your assigned tools and shortcuts
            </p>
          </div>
        </div>
      </div>

      {showAiFeatured ? (
        <button
          type="button"
          onClick={() => onOpenView("ai-content-studio")}
          className="mb-4 flex w-full items-center gap-4 rounded-3xl p-5 text-left transition-transform hover:-translate-y-0.5"
          style={{
            background: "linear-gradient(135deg, #5b21b6 0%, #7c3aed 50%, #4f46e5 100%)",
            boxShadow: "0 12px 32px rgba(91,33,182,0.25)",
          }}
        >
          <div
            className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl"
            style={{ background: "rgba(255,255,255,0.18)" }}
          >
            <Sparkles className="h-7 w-7 text-white" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-extrabold text-white">AI Content Studio</h2>
            <p className="mt-0.5 text-sm text-white/85">
              Generate premium learning content from textbooks
            </p>
          </div>
          <ChevronRight className="h-6 w-6 shrink-0 text-white/90" />
        </button>
      ) : null}

      {quickTiles.length > 0 ? (
        <>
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
            {quickTiles.map((tile) => {
              const Icon = tile.icon;
              return (
                <button
                  key={tile.id}
                  type="button"
                  onClick={() => onOpenView(tile.id)}
                  className="flex min-h-[112px] flex-col items-start rounded-2xl border p-4 text-left transition-transform hover:-translate-y-0.5"
                  style={{
                    background: "var(--m-surface)",
                    borderColor: tile.ai
                      ? "rgba(124,58,237,0.35)"
                      : tile.ott
                        ? "rgba(245,158,11,0.35)"
                        : "var(--m-border)",
                  }}
                >
                  <div
                    className="mb-2.5 flex h-11 w-11 items-center justify-center rounded-xl"
                    style={{
                      background: tile.ai
                        ? "rgba(124,58,237,0.14)"
                        : tile.ott
                          ? "rgba(245,158,11,0.14)"
                          : "rgba(30,123,82,0.12)",
                    }}
                  >
                    <Icon
                      className="h-5 w-5"
                      style={{
                        color: tile.ai ? "#7c3aed" : tile.ott ? "#B8973A" : "#1E7B52",
                      }}
                    />
                  </div>
                  <span className="font-bold leading-snug" style={{ color: "var(--m-text)" }}>
                    {tile.label}
                  </span>
                </button>
              );
            })}
          </div>
        </>
      ) : null}

      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        className="mt-6 flex w-full items-center justify-between rounded-3xl px-5 py-4"
        style={{ background: "var(--m-primary)" }}
      >
        <div className="text-left">
          <div className="text-base font-extrabold text-white">All modules</div>
          <div className="mt-0.5 text-sm" style={{ color: "rgba(255,255,255,0.85)" }}>
            {allModules.length} tools · organized by category
          </div>
        </div>
        <div
          className="flex h-10 w-10 items-center justify-center rounded-full"
          style={{ background: "rgba(255,255,255,0.2)" }}
        >
          <ArrowRight className="h-5 w-5 text-white" />
        </div>
      </button>

      {showAll && (
        <div className="mt-4 space-y-2">
          {allModules.map((item) => {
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
                    <div className="truncate text-xs" style={{ color: "var(--m-text-muted)" }}>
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
