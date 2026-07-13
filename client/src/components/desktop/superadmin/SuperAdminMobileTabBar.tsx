import { Grid3x3, LayoutGrid, LibraryBig, PlayCircle, User, type LucideIcon } from "lucide-react";
import type { SuperAdminView } from "@/lib/super-admin-views";
import { cn } from "@/lib/utils";

type Tab = {
  view: SuperAdminView;
  label: string;
  icon: LucideIcon;
  match: SuperAdminView[];
};

/** Matches mobile SuperAdminSwiggyTabBar: Dashboard · Modules · Paths · OTT · Account */
const TABS: Tab[] = [
  { view: "dashboard", label: "Dashboard", icon: Grid3x3, match: ["dashboard"] },
  { view: "modules", label: "Modules", icon: LayoutGrid, match: ["modules", "admins", "products", "analytics", "subscriptions", "operators", "calendar", "periods", "exams", "viswam-ott-access", "daily-dose", "home-banners", "ai-content-studio", "subjects-and-content"] },
  { view: "learning-paths", label: "Paths", icon: LibraryBig, match: ["learning-paths"] },
  { view: "viswam-ott", label: "OTT", icon: PlayCircle, match: ["viswam-ott"] },
  {
    view: "settings",
    label: "Account",
    icon: User,
    match: ["settings", "student-analytics"],
  },
];

/** Mobile-style bottom tab bar for the Super Admin desktop (.exe) experience. */
export function SuperAdminMobileTabBar({
  currentView,
  onOpenView,
}: {
  currentView: SuperAdminView;
  onOpenView: (view: SuperAdminView) => void;
}) {
  return (
    <nav className="viswam-desktop-tabbar" aria-label="Super admin navigation">
      <div className="viswam-desktop-tabbar-row">
        {TABS.map((tab) => {
          const active = tab.match.includes(currentView);
          const Icon = tab.icon;
          return (
            <button
              key={tab.view}
              type="button"
              onClick={() => onOpenView(tab.view)}
              className={cn("viswam-desktop-tab", active && "viswam-desktop-tab--active")}
            >
              <Icon className="h-5 w-5" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
