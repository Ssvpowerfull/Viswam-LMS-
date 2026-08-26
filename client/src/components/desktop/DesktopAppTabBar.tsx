import { useEffect, useMemo, useState } from "react";
import { useLocation } from "wouter";
import {
  Download,
  Home,
  GraduationCap,
  User,
  ClipboardCheck,
  Users,
  Sun,
} from "lucide-react";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { fetchAuthUser } from "@/lib/auth-session";
import {
  switchToAbacusPortal,
  shouldShowAbacusPortalEntry,
  resolvePortalUser,
} from "@/lib/product-access";
import { PortalCenterButton } from "@/components/desktop/AbacusDesktopTabBar";
import { MY_PROGRAMS_LABEL } from "@/lib/desktop/paths-navigation";
import { cn } from "@/lib/utils";
import { usePathWithSearch } from "@/lib/desktop/use-url-tab";

type TabItem = {
  href: string;
  label: string;
  icon: typeof Home;
  match: (path: string) => boolean;
};

type Role = "student" | "teacher" | "admin" | null;

function detectRole(path: string, token: boolean): Role {
  if (!token) return null;
  if (path.startsWith("/abacus")) return null;
  if (path.startsWith("/admin")) return "admin";
  if (path.startsWith("/teacher")) return "teacher";
  if (
    path === "/dashboard" ||
    path.startsWith("/learning-paths") ||
    path.startsWith("/student/abacus") ||
    path.startsWith("/edu-ott") ||
    path.startsWith("/student/") ||
    path.startsWith("/student-exams") ||
    path.startsWith("/subject/") ||
    path === "/profile" ||
    path.startsWith("/tests") ||
    path.startsWith("/quiz")
  ) {
    return "student";
  }
  return null;
}

function pathOnly(p: string): string {
  return p.split("?")[0] || p;
}

/** Abacus practice reports opened from Account — keep Account tab active. */
function isTeacherAbacusAccountReportPath(p: string): boolean {
  const path = pathOnly(p);
  return (
    path === "/teacher/abacus/reports" ||
    path === "/teacher/abacus/practice/results" ||
    path.startsWith("/teacher/abacus/reports/") ||
    path.startsWith("/teacher/abacus/practice/results/")
  );
}

/** Leaderboard / OMR Results opened from Account — keep Account tab active. */
function isStaffOmrAccountPath(p: string, role: "admin" | "teacher"): boolean {
  const path = pathOnly(p);
  return (
    path === `/${role}/omr-leaderboard` ||
    path === `/${role}/omr-results` ||
    path.startsWith(`/${role}/omr-leaderboard/`) ||
    path.startsWith(`/${role}/omr-results/`)
  );
}

function isStudentAbacusAccountReportPath(p: string): boolean {
  const path = pathOnly(p);
  return (
    path === "/student/abacus/practice/results" ||
    path.startsWith("/student/abacus/practice/results/")
  );
}

const STUDENT_TABS_BASE: TabItem[] = [
  { href: "/dashboard", label: "Home", icon: Home, match: (p) => p === "/dashboard" },
  {
    href: "/learning-paths",
    label: MY_PROGRAMS_LABEL,
    icon: GraduationCap,
    match: (p) =>
      p.startsWith("/learning-paths") ||
      (p.startsWith("/student/abacus") && !isStudentAbacusAccountReportPath(p)),
  },
  {
    href: "/student/daily-dose",
    label: "Daily Dose",
    icon: Sun,
    match: (p) => p.startsWith("/student/daily-dose"),
  },
  {
    href: "/student-exams",
    label: "Exams",
    icon: ClipboardCheck,
    match: (p) => p.startsWith("/student-exams"),
  },
  {
    href: "/edu-ott/downloads",
    label: "Downloads",
    icon: Download,
    match: (p) => p.startsWith("/edu-ott/downloads"),
  },
  {
    href: "/profile",
    label: "Account",
    icon: User,
    match: (p) => p === "/profile" || isStudentAbacusAccountReportPath(p),
  },
];

const TEACHER_TABS_BASE: TabItem[] = [
  {
    href: "/teacher/dashboard",
    label: "Home",
    icon: Home,
    match: (p) => {
      if (p === "/teacher/dashboard") return true;
      if (!p.startsWith("/teacher/dashboard")) return false;
      const q = p.includes("?") ? p.split("?")[1] : "";
      const tab = new URLSearchParams(q).get("tab");
      return !tab || tab === "overview";
    },
  },
  {
    href: "/teacher/dashboard?tab=content",
    label: "My Programs",
    icon: GraduationCap,
    match: (p) =>
      p.includes("tab=content") ||
      (p.startsWith("/teacher/abacus") && !isTeacherAbacusAccountReportPath(p)),
  },
  {
    href: "/teacher/daily-dose",
    label: "Daily Dose",
    icon: Sun,
    match: (p) => p.startsWith("/teacher/daily-dose"),
  },
  {
    href: "/teacher/downloads",
    label: "Downloads",
    icon: Download,
    match: (p) => p.startsWith("/teacher/downloads"),
  },
  {
    href: "/teacher/dashboard?tab=account",
    label: "Account",
    icon: User,
    match: (p) =>
      p.includes("tab=account") ||
      isTeacherAbacusAccountReportPath(p) ||
      isStaffOmrAccountPath(p, "teacher"),
  },
];

const ADMIN_TABS: TabItem[] = [
  {
    href: "/admin/dashboard",
    label: "Home",
    icon: Home,
    match: (p) => {
      if (p === "/admin/dashboard") return true;
      if (!p.startsWith("/admin/dashboard")) return false;
      const q = p.includes("?") ? p.split("?")[1] : "";
      const tab = new URLSearchParams(q).get("tab");
      return !tab || tab === "overview";
    },
  },
  {
    href: "/admin/dashboard?tab=teachers",
    label: "Teachers",
    icon: Users,
    match: (p) => p.includes("tab=teachers"),
  },
  {
    href: "/admin/dashboard?tab=learning-paths",
    label: "My Programs",
    icon: GraduationCap,
    match: (p) =>
      p.includes("tab=learning-paths") || p.startsWith("/admin/abacus"),
  },
  {
    href: "/admin/daily-dose",
    label: "Daily Dose",
    icon: Sun,
    match: (p) => p.startsWith("/admin/daily-dose"),
  },
  {
    href: "/admin/downloads",
    label: "Download",
    icon: Download,
    match: (p) => p.startsWith("/admin/downloads"),
  },
  {
    href: "/admin/dashboard?tab=account",
    label: "Account",
    icon: User,
    match: (p) => p.includes("tab=account") || isStaffOmrAccountPath(p, "admin"),
  },
];

function TabButton({ tab, active }: { tab: TabItem; active: boolean }) {
  const [, setLocation] = useLocation();
  const Icon = tab.icon;
  return (
    <button
      type="button"
      onClick={() => setLocation(tab.href)}
      className={cn("viswam-desktop-tab", active && "viswam-desktop-tab--active")}
    >
      <Icon className="h-5 w-5 shrink-0" />
      <span className="max-w-full truncate text-[11px] leading-tight">{tab.label}</span>
    </button>
  );
}

/** Mobile-style bottom tab bar — Windows desktop (.exe) only. */
export function DesktopAppTabBar() {
  const [location, setLocation] = useLocation();
  const pathWithSearch = usePathWithSearch();
  const [hasToken, setHasToken] = useState(false);
  const [accessTick, setAccessTick] = useState(0);

  useEffect(() => {
    setHasToken(Boolean(localStorage.getItem("authToken")));
    const onStorage = () => setHasToken(Boolean(localStorage.getItem("authToken")));
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [location]);

  useEffect(() => {
    if (!hasToken) return;
    void fetchAuthUser().then(() => setAccessTick((n) => n + 1));
  }, [hasToken, location]);

  const role = useMemo(() => detectRole(location, hasToken), [location, hasToken]);
  const portalUser = resolvePortalUser();
  const tabs = useMemo(() => {
    if (role === "student") return STUDENT_TABS_BASE;
    if (role === "teacher") return TEACHER_TABS_BASE;
    return ADMIN_TABS;
  }, [role]);
  const showAbacusCenter =
    (role === "student" || role === "teacher") && shouldShowAbacusPortalEntry(portalUser);

  if (!isDesktopApp() || !role) return null;

  if (showAbacusCenter) {
    const examsTab = tabs.find((t) => t.href === "/student-exams");
    const otherTabs = tabs.filter((t) => t.href !== "/student-exams");
    const splitAt = Math.ceil(otherTabs.length / 2);
    const left = otherTabs.slice(0, splitAt);
    const right = otherTabs.slice(splitAt);
    if (examsTab && !left.includes(examsTab) && !right.includes(examsTab)) {
      left.push(examsTab);
    }

    return (
      <nav className="viswam-desktop-tabbar" aria-label="Main navigation">
        <div className="viswam-desktop-tabbar-row viswam-desktop-tabbar-row--portal">
          <div className="viswam-desktop-tabbar-side">
            {left.map((tab) => (
              <TabButton
                key={tab.href}
                tab={tab}
                active={tab.match(pathWithSearch)}
              />
            ))}
          </div>
          <PortalCenterButton
            portal="abacus"
            onClick={() => setLocation(switchToAbacusPortal(portalUser?.role))}
          />
          <div className="viswam-desktop-tabbar-side">
            {right.map((tab) => (
              <TabButton
                key={tab.href}
                tab={tab}
                active={tab.match(pathWithSearch)}
              />
            ))}
          </div>
        </div>
      </nav>
    );
  }

  return (
    <nav className="viswam-desktop-tabbar" aria-label="Main navigation">
      <div className="viswam-desktop-tabbar-row">
        {tabs.map((tab) => (
          <TabButton
            key={`${tab.href}-${tab.label}`}
            tab={tab}
            active={tab.match(pathWithSearch)}
          />
        ))}
      </div>
    </nav>
  );
}

function isDesktopAuthRoute(path: string): boolean {
  return (
    path === "/" ||
    path === "/login" ||
    path === "/signin" ||
    path.startsWith("/auth/")
  );
}

/** Wrap page content in the centered mobile-width app frame (.exe only). */
export function DesktopAppPageShell({ children }: { children: React.ReactNode }) {
  const [location] = useLocation();
  if (!isDesktopApp()) return <>{children}</>;
  if (isDesktopAuthRoute(location)) return <>{children}</>;
  return <div className="viswam-desktop-frame pb-28">{children}</div>;
}
