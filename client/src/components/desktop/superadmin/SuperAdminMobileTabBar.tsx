import { useMemo } from "react";
import {
  Grid3x3,
  LayoutGrid,
  LibraryBig,
  LineChart,
  PlayCircle,
  User,
  type LucideIcon,
} from "lucide-react";
import type { SuperAdminView } from "@/lib/super-admin-views";
import { cn } from "@/lib/utils";
import {
  superAdminCanAccessModule,
  type SuperAdminAccessUser,
} from "@/lib/super-admin-access";
import { getUser } from "@/lib/auth-utils";

type Tab = {
  view: SuperAdminView;
  label: string;
  icon: LucideIcon;
  match: SuperAdminView[];
  /** Module id required to show this tab (shell tabs omit). */
  requireModule?: string;
};

/** EXE Super Admin chrome: Dashboard · Modules · Usage · Paths · OTT · Account */
const TABS: Tab[] = [
  { view: "dashboard", label: "Dashboard", icon: Grid3x3, match: ["dashboard"] },
  {
    view: "modules",
    label: "Modules",
    icon: LayoutGrid,
    match: [
      "modules",
      "admins",
      "products",
      "subscriptions",
      "operators",
      "calendar",
      "periods",
      "exams",
      "omr-assessments",
      "viswam-ott-access",
      "daily-dose",
      "home-banners",
      "subjects-and-content",
    ],
  },
  {
    view: "analytics",
    label: "Usage",
    icon: LineChart,
    match: ["analytics"],
    requireModule: "analytics",
  },
  {
    view: "learning-paths",
    label: "Paths",
    icon: LibraryBig,
    match: ["learning-paths"],
    requireModule: "subjects-and-content",
  },
  {
    view: "viswam-ott",
    label: "OTT",
    icon: PlayCircle,
    match: ["viswam-ott"],
    requireModule: "viswam-ott-studio",
  },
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
  accessUser,
}: {
  currentView: SuperAdminView;
  onOpenView: (view: SuperAdminView) => void;
  accessUser?: SuperAdminAccessUser;
}) {
  const user = accessUser ?? (getUser() as SuperAdminAccessUser);
  const tabs = useMemo(
    () =>
      TABS.filter((tab) => {
        if (!tab.requireModule) return true;
        return superAdminCanAccessModule(user, tab.requireModule);
      }),
    [user],
  );

  return (
    <nav className="viswam-desktop-tabbar viswam-desktop-tabbar--superadmin" aria-label="Super admin navigation">
      <div className="viswam-desktop-tabbar-row">
        {tabs.map((tab) => {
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
