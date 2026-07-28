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
import {
  VdPage,
  VdPageHeader,
  VdHero,
  VdActionTile,
  VdListRow,
  VdSectionTitle,
} from "@/components/desktop/ui/premium";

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
    <VdPage>
      <VdPageHeader
        badge="Super Admin"
        title="Dashboard"
        subtitle="Platform overview and shortcuts"
      />

      <VdHero gradient="navy" className="mb-4 !bg-gradient-to-br !from-[#080d1a] !via-[#0e1a30] !to-[#1a3557]">
        <div className="relative flex items-center gap-4">
          <div
            className="flex h-14 w-14 items-center justify-center rounded-2xl"
            style={{ background: "rgba(241,138,31,0.16)" }}
          >
            <ShieldCheck className="h-7 w-7" style={{ color: "#f18a1f" }} />
          </div>
          <div className="min-w-0">
            <h2 className="text-xl font-extrabold" style={{ color: "#ffffff" }}>
              Command center
            </h2>
            <p className="mt-0.5 text-sm" style={{ color: "rgba(255,255,255,0.78)" }}>
              Your assigned tools and shortcuts
            </p>
          </div>
        </div>
      </VdHero>

      {showAiFeatured ? (
        <button
          type="button"
          onClick={() => onOpenView("ai-content-studio")}
          className="vd-pressable mb-4 flex w-full items-center gap-4 rounded-3xl p-5 text-left"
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
          <VdSectionTitle
            action={
              <button
                type="button"
                onClick={() => setShowAll((v) => !v)}
                className="text-sm font-bold"
                style={{ color: "var(--m-primary)" }}
              >
                {showAll ? "Hide" : "See all"}
              </button>
            }
            className="mb-3"
          >
            Quick actions
          </VdSectionTitle>

          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
            {quickTiles.map((tile) => (
              <VdActionTile
                key={tile.id}
                title={tile.label}
                icon={tile.icon}
                onClick={() => onOpenView(tile.id)}
                accent={tile.ai ? "ai" : tile.ott ? "ott" : "emerald"}
              />
            ))}
          </div>
        </>
      ) : null}

      <button
        type="button"
        onClick={() => setShowAll((v) => !v)}
        className="vd-pressable mt-6 flex w-full items-center justify-between rounded-3xl px-5 py-4"
        style={{
          background: "linear-gradient(135deg, #0b1f3a 0%, #1a3557 55%, #f18a1f 160%)",
        }}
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
              <VdListRow
                key={item.id}
                title={item.label}
                subtitle={meta?.description}
                icon={Icon}
                onClick={() => onOpenView(item.id)}
              />
            );
          })}
        </div>
      )}
    </VdPage>
  );
}
