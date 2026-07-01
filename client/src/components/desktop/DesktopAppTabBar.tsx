import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "wouter";
import {
  BookOpen,
  Download,
  Home,
  PlayCircle,
  GraduationCap,
  User,
  ClipboardCheck,
  Users,
} from "lucide-react";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { getUser } from "@/lib/auth-utils";
import { fetchAuthUser } from "@/lib/auth-session";
import { switchToAbacusPortal, shouldShowAbacusPortalEntry, resolvePortalUser } from "@/lib/product-access";
import { PortalCenterButton } from "@/components/desktop/AbacusDesktopTabBar";
import { cn } from "@/lib/utils";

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

const STUDENT_TABS: TabItem[] = [
  { href: "/dashboard", label: "Home", icon: Home, match: (p) => p === "/dashboard" },
  {
    href: "/student-exams",
    label: "Exams",
    icon: ClipboardCheck,
    match: (p) => p.startsWith("/student-exams"),
  },
  {
    href: "/edu-ott",
    label: "OTT",
    icon: PlayCircle,
    match: (p) => p.startsWith("/edu-ott") && !p.includes("/downloads"),
  },
  { href: "/learning-paths", label: "Learn", icon: BookOpen, match: (p) => p.startsWith("/learning-paths") },
  { href: "/profile", label: "Profile", icon: User, match: (p) => p === "/profile" },
];

const TEACHER_TABS: TabItem[] = [
  {
    href: "/teacher/dashboard",
    label: "Home",
    icon: Home,
    match: (p) =>
      p === "/teacher/dashboard" ||
      (p.startsWith("/teacher/dashboard") &&
        !p.includes("tab=") &&
        !p.includes("tab=content") &&
        !p.includes("tab=account") &&
        !p.includes("tab=periods") &&
        !p.includes("tab=classes") &&
        !p.includes("tab=ott")),
  },
  {
    href: "/teacher/dashboard?tab=content",
    label: "My Classes",
    icon: GraduationCap,
    match: (p) => p.includes("tab=content"),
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
    match: (p) => p.includes("tab=account"),
  },
];

const ADMIN_TABS: TabItem[] = [
  {
    href: "/admin/dashboard",
    label: "Home",
    icon: Home,
    match: (p) =>
      p === "/admin/dashboard" ||
      (p.startsWith("/admin/dashboard") &&
        !p.includes("tab=learning-paths") &&
        !p.includes("tab=teachers") &&
        !p.includes("tab=account") &&
        !p.includes("tab=periods")),
  },
  {
    href: "/admin/dashboard?tab=teachers",
    label: "Teachers",
    icon: Users,
    match: (p) => p.includes("tab=teachers"),
  },
  {
    href: "/admin/dashboard?tab=learning-paths",
    label: "Classes",
    icon: GraduationCap,
    match: (p) => p.includes("tab=learning-paths"),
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
    match: (p) => p.includes("tab=account"),
  },
];

function TabLink({ tab, active }: { tab: TabItem; active: boolean }) {
  const Icon = tab.icon;
  return (
    <Link
      href={tab.href}
      className={cn("viswam-desktop-tab", active && "viswam-desktop-tab--active")}
    >
      <Icon className="h-5 w-5 shrink-0" />
      <span className="max-w-full truncate text-[11px] leading-tight">{tab.label}</span>
    </Link>
  );
}

/** Mobile-style bottom tab bar — Windows desktop (.exe) only. */
export function DesktopAppTabBar() {
  const [location, setLocation] = useLocation();
  const [hasToken, setHasToken] = useState(false);
  const [, setAccessTick] = useState(0);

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
  const showAbacusCenter =
    (role === "student" || role === "teacher") && shouldShowAbacusPortalEntry(portalUser);

  if (!isDesktopApp() || !role) return null;

  const tabs = role === "student" ? STUDENT_TABS : role === "teacher" ? TEACHER_TABS : ADMIN_TABS;
  const pathAndSearch =
    typeof window !== "undefined" ? window.location.pathname + window.location.search : location;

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
              <TabLink
                key={tab.href}
                tab={tab}
                active={tab.match(pathAndSearch) || tab.match(location)}
              />
            ))}
          </div>
          <PortalCenterButton
            portal="abacus"
            onClick={() => setLocation(switchToAbacusPortal(portalUser?.role))}
          />
          <div className="viswam-desktop-tabbar-side">
            {right.map((tab) => (
              <TabLink
                key={tab.href}
                tab={tab}
                active={tab.match(pathAndSearch) || tab.match(location)}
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
        {tabs.map((tab) => {
          const active = tab.match(pathAndSearch) || tab.match(location);
          return <TabLink key={`${tab.href}-${tab.label}`} tab={tab} active={active} />;
        })}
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
