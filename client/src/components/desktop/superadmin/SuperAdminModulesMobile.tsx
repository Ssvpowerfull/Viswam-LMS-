import { useMemo } from "react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { SuperAdminPageShell } from "./SuperAdminPageShell";
import { SUPER_ADMIN_NAV_ITEMS, SUPER_ADMIN_VIEW_META } from "@/lib/super-admin-view-meta";
import type { SuperAdminView } from "@/lib/super-admin-views";
import {
  superAdminCanAccessModule,
  type SuperAdminAccessUser,
} from "@/lib/super-admin-access";
import { getUser } from "@/lib/auth-utils";

/** Desktop (.exe) Super Admin Modules tab — matches mobile module grid. */
export default function SuperAdminModulesMobile({
  onOpenView,
  accessUser,
}: {
  onOpenView: (view: SuperAdminView) => void;
  accessUser?: SuperAdminAccessUser;
}) {
  const user = accessUser ?? (getUser() as SuperAdminAccessUser);
  const items = useMemo(
    () =>
      SUPER_ADMIN_NAV_ITEMS.filter(
        (item) => item.id !== "dashboard" && superAdminCanAccessModule(user, item.id),
      ),
    [user],
  );

  return (
    <SuperAdminPageShell
      title="Modules"
      subtitle="Open workspaces you have been granted"
      showBack={false}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        {items.length === 0 ? (
          <p className="text-sm" style={{ color: "var(--m-text-muted)" }}>
            No modules assigned. Ask the platform owner to grant tool access.
          </p>
        ) : null}
        {items.map((item) => {
          const Icon = item.icon as LucideIcon;
          const meta = SUPER_ADMIN_VIEW_META[item.id];
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onOpenView(item.id)}
              className="flex items-center gap-3 rounded-2xl border p-4 text-left"
              style={{ background: "var(--m-surface)", borderColor: "var(--m-border)" }}
            >
              <div
                className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl"
                style={{ background: "var(--m-accent-muted)" }}
              >
                <Icon className="h-5 w-5" style={{ color: "var(--m-accent)" }} />
              </div>
              <div className="min-w-0 flex-1">
                <div className="font-bold" style={{ color: "var(--m-text)" }}>
                  {item.id === "analytics" ? "Usage Report" : item.label}
                </div>
                {meta?.description ? (
                  <div className="text-xs" style={{ color: "var(--m-text-muted)" }}>
                    {meta.description}
                  </div>
                ) : null}
              </div>
              <ChevronRight className="h-4 w-4 shrink-0" style={{ color: "var(--m-text-muted)" }} />
            </button>
          );
        })}
      </div>
    </SuperAdminPageShell>
  );
}
