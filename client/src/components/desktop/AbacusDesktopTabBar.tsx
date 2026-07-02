import { useMemo } from "react";
import { Link, useLocation } from "wouter";
import { Calculator, GraduationCap, type LucideIcon } from "lucide-react";
import { isDesktopApp } from "@/lib/is-desktop-app";
import { getUser } from "@/lib/auth-utils";
import {
  hasViswamAccess,
  isStandaloneAbacusPortal,
  switchToViswamPortal,
} from "@/lib/product-access";
import { isLmsAbacusPath } from "@/lib/lms-abacus-routes";
import { ABACUS_STUDENT_PRIMARY_NAV } from "@/lib/abacus-student-nav";
import { abacusTeacherNavItems } from "@/lib/abacus-teacher-nav";
import { abacusStudentNavActiveId } from "@/lib/abacus-student-nav";
import { abacusTeacherNavActiveId } from "@/lib/abacus-teacher-nav";
import { cn } from "@/lib/utils";

type TabItem = {
  href: string;
  label: string;
  icon: LucideIcon;
  id: string;
};

function PortalCenterButton({
  portal,
  onClick,
}: {
  portal: "abacus" | "viswam";
  onClick: () => void;
}) {
  const isAbacus = portal === "abacus";
  const Icon = isAbacus ? Calculator : GraduationCap;
  const title = isAbacus ? "Abacus" : "LMS";

  return (
    <button
      type="button"
      onClick={onClick}
      className="viswam-desktop-portal-center"
      aria-label={isAbacus ? "Open Abacus portal" : "Open Viswam LMS portal"}
    >
      <span className="viswam-desktop-portal-center-btn">
        <Icon className="h-5 w-5" style={{ color: "#7A5300" }} />
      </span>
      <span className="viswam-desktop-portal-center-label">{title}</span>
    </button>
  );
}

function resolveAbacusNavRole(location: string): "teacher" | "student" {
  if (location.startsWith("/abacus/teacher")) return "teacher";
  if (location.startsWith("/abacus/student")) return "student";
  const user = getUser();
  const role = user?.role || localStorage.getItem("userRole") || "";
  if (role === "teacher") return "teacher";
  if (role === "student") return "student";
  try {
    const raw = localStorage.getItem("student");
    if (raw) {
      const parsed = JSON.parse(raw) as { role?: string };
      if (parsed.role === "teacher") return "teacher";
    }
  } catch {
    /* ignore */
  }
  return "student";
}

function tabShortLabel(id: string, label: string): string {
  if (id === "tool") return "Tool";
  if (id === "results") return "My";
  const first = label.split(" ")[0];
  return first === "Teacher" ? "Tool" : first;
}

function TabLink({ tab, active }: { tab: TabItem; active: boolean }) {
  const Icon = tab.icon;
  return (
    <Link
      href={tab.href}
      className={cn("viswam-desktop-tab", active && "viswam-desktop-tab--active")}
    >
      <Icon className="h-5 w-5" />
      <span>{tabShortLabel(tab.id, tab.label)}</span>
    </Link>
  );
}

/** Bottom tab bar for Abacus routes on desktop (.exe) — parity with mobile CustomTabBar. */
export function AbacusDesktopTabBar() {
  const [location, setLocation] = useLocation();
  const user = getUser();

  const isAbacusRoute = location.startsWith("/abacus") && !isLmsAbacusPath(location);
  const navRole = resolveAbacusNavRole(location);
  const isTeacher = navRole === "teacher";
  const standalone = isStandaloneAbacusPortal(user);

  const activeId = useMemo(() => {
    const search = typeof window !== "undefined" ? window.location.search : "";
    return isTeacher
      ? abacusTeacherNavActiveId(location, search)
      : abacusStudentNavActiveId(location, search);
  }, [location, isTeacher]);

  if (!isDesktopApp() || !isAbacusRoute || !standalone) return null;

  const tabs: TabItem[] = (isTeacher
    ? abacusTeacherNavItems(user?.isSchoolLogin === true)
    : ABACUS_STUDENT_PRIMARY_NAV
  )
    .filter((item) => item.href)
    .map((item) => ({
      id: item.id,
      href: item.href!,
      label: item.label,
      icon: item.icon,
    }));

  const splitAt = Math.ceil(tabs.length / 2);
  const left = tabs.slice(0, splitAt);
  const right = tabs.slice(splitAt);
  const showViswamCenter = hasViswamAccess(user);

  return (
    <nav className="viswam-desktop-tabbar" aria-label="Abacus navigation">
      <div className="viswam-desktop-tabbar-row viswam-desktop-tabbar-row--portal">
        <div className="viswam-desktop-tabbar-side">
          {left.map((tab) => (
            <TabLink key={tab.id} tab={tab} active={activeId === tab.id} />
          ))}
        </div>
        {showViswamCenter ? (
          <PortalCenterButton
            portal="viswam"
            onClick={() => setLocation(switchToViswamPortal(user?.role))}
          />
        ) : null}
        <div className="viswam-desktop-tabbar-side">
          {right.map((tab) => (
            <TabLink key={tab.id} tab={tab} active={activeId === tab.id} />
          ))}
        </div>
      </div>
    </nav>
  );
}

export { PortalCenterButton };
