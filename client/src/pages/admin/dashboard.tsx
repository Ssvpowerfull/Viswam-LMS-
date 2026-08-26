// @ts-nocheck
import { Suspense, lazy, useState, useEffect, useCallback } from 'react';
import { PremiumDashboardShell, type PremiumNavItem } from '@/components/layout/PremiumDashboardShell';
import { API_BASE_URL } from '@/lib/api-config';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  LayoutDashboard,
  GraduationCap,
  Users,
  Play,
  Target,
  Calendar as CalendarIcon,
  CalendarDays,
  Clock,
  UserCircle,
} from 'lucide-react';
import { useLocation } from 'wouter';
const ClassDashboard = lazy(() => import('@/components/admin/class-dashboard'));
const TeacherManagement = lazy(() => import('@/components/admin/teacher-management'));
const PeriodManagement = lazy(() => import('@/components/admin/PeriodManagement'));
const AdminLearningPaths = lazy(() => import('@/components/admin/learning-paths'));
const AdminEduOTT = lazy(() => import('@/components/admin/admin-eduott'));
const AdminCalendar = lazy(() => import('@/components/admin/admin-calendar'));
const TimetableManagement = lazy(() => import('@/components/admin/timetable-management'));
const AdminHomeMobile = lazy(() => import('@/components/desktop/admin/AdminHomeMobile'));
const AdminTeachersMobile = lazy(() => import('@/components/desktop/admin/AdminTeachersMobile'));
const AdminLearningPathsStreaming = lazy(
  () => import('@/components/desktop/admin/AdminLearningPathsStreaming'),
);
const PeriodsListMobile = lazy(() => import('@/components/desktop/PeriodsListMobile'));
import { ChangePasswordCard } from '@/components/auth/ChangePasswordCard';
import { AccountScreenMobile } from '@/components/desktop/AccountScreenMobile';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { applyDesktopAppShellClass } from '@/lib/desktop-app-shell';
import { fetchAuthUser, peekCachedAuthUser } from '@/lib/auth-session';
import { getUser } from '@/lib/auth-utils';
import { useUrlTabParam } from '@/lib/desktop/use-url-tab';
import { ProgramsBrowseLoading } from '@/components/super-admin/StreamingLearningPathsBrowse';
import { Loader2 } from 'lucide-react';
import { VdLoading, VdPage, VdPageHeader, VdSurface } from '@/components/desktop/ui/premium';

const DESKTOP_APP = isDesktopApp();

const lazySectionFallback = (
  <VdSurface className="text-xs sm:text-sm" variant="glass">
    <span style={{ color: 'var(--m-text-muted)' }}>Loading section...</span>
  </VdSurface>
);

const desktopProgramsFallback = (
  <div className="vd-content flex min-h-[calc(100dvh-5rem)] flex-col px-4 pb-28 pt-3 sm:px-6">
    <ProgramsBrowseLoading label="Loading My Programs…" />
  </div>
);

const desktopLazyFallback = (
  <div className="vd-content flex min-h-[50vh] flex-col items-center justify-center gap-3 px-4 py-24">
    <Loader2 className="h-9 w-9 animate-spin" style={{ color: 'var(--m-accent)' }} />
    <p className="text-sm" style={{ color: 'var(--m-text-muted)' }}>
      Loading…
    </p>
  </div>
);

const VALID_ADMIN_TABS = new Set([
  'overview',
  'classes',
  'teachers',
  'periods',
  'learning-paths',
  'eduott',
  'calendar',
  'timetable',
  'account',
]);

function cachedAdminUser(): { role?: string; _id?: string; id?: string } | null {
  const cached = (peekCachedAuthUser() || getUser()) as {
    role?: string;
    _id?: string;
    id?: string;
  } | null;
  return cached?.role === 'admin' ? cached : null;
}

const AdminDashboard = () => {
  usePageTitle('Admin Dashboard');
  const [, setLocation] = useLocation();
  const desktopTab = useUrlTabParam(VALID_ADMIN_TABS, 'overview', {
    subjects: 'overview',
    students: 'classes',
  });
  const [webTab, setWebTab] = useState('overview');
  const activeTab = DESKTOP_APP ? desktopTab : webTab;
  useEffect(() => {
    applyDesktopAppShellClass();
  }, []);
  const initialAdmin = cachedAdminUser();
  const hasAuthToken =
    typeof window !== 'undefined' && Boolean(localStorage.getItem('authToken'));
  const [isAuthenticated, setIsAuthenticated] = useState(
    () => Boolean(initialAdmin || hasAuthToken),
  );
  const [isLoading, setIsLoading] = useState(
    () => !initialAdmin && !hasAuthToken,
  );
  const [userData, setUserData] = useState<any>(() => initialAdmin);
  const [adminId, setAdminId] = useState<string | null>(
    () => initialAdmin?._id || initialAdmin?.id || null,
  );
  const adminNavItems: PremiumNavItem[] = [
    { id: 'overview', label: 'Home', icon: LayoutDashboard },
    { id: 'classes', label: 'Classes', icon: GraduationCap },
    { id: 'teachers', label: 'Teachers', icon: Users },
    { id: 'periods', label: 'Periods', icon: Clock },
    { id: 'learning-paths', label: 'Learning Paths', icon: Target },
    { id: 'eduott', label: 'Viswam OTT', icon: Play, ottAccent: true },
    { id: 'timetable', label: 'Timetable', icon: CalendarDays },
    { id: 'calendar', label: 'Calendar', icon: CalendarIcon },
    { id: 'account', label: 'Account', icon: UserCircle },
  ];


  // Validate session in background; render immediately when a cached admin user exists.
  useEffect(() => {
    let cancelled = false;

    const checkAuth = async () => {
      const token = localStorage.getItem('authToken');
      if (!token) {
        window.location.href = '/signin';
        return;
      }

      try {
        const user = (await fetchAuthUser()) as {
          role?: string;
          _id?: string;
          id?: string;
        } | null;
        if (cancelled) return;

        if (user?.role === 'admin') {
          setUserData(user);
          setAdminId(user._id || user.id || null);
          setIsAuthenticated(true);
          return;
        }

        if (user) {
          window.location.href = '/signin';
          return;
        }

        const cached = cachedAdminUser();
        if (cached) {
          setUserData(cached);
          setAdminId(cached._id || cached.id || null);
          setIsAuthenticated(true);
          return;
        }

        window.location.href = '/signin';
      } catch {
        if (cancelled) return;
        const cached = cachedAdminUser();
        if (cached) {
          setUserData(cached);
          setAdminId(cached._id || cached.id || null);
          setIsAuthenticated(true);
        } else {
          window.location.href = '/signin';
        }
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };

    void checkAuth();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.add('dashboard-no-scrollbar');
    document.body.classList.add('dashboard-no-scrollbar');
    return () => {
      document.documentElement.classList.remove('dashboard-no-scrollbar');
      document.body.classList.remove('dashboard-no-scrollbar');
    };
  }, []);

  useEffect(() => {
    if (DESKTOP_APP) return;
    const raw = typeof window !== 'undefined' ? window.location.search : '';
    const q = raw.startsWith('?') ? raw.slice(1) : raw;
    const tab = new URLSearchParams(q).get('tab');
    if (tab === 'subjects') {
      setWebTab('overview');
      return;
    }
    if (tab === 'students') {
      setWebTab('classes');
      return;
    }
    if (tab && VALID_ADMIN_TABS.has(tab)) {
      setWebTab(tab);
    }
  }, []);

  const navigateTab = useCallback(
    (next: string) => {
      if (DESKTOP_APP) {
        const base = "/admin/dashboard";
        setLocation(next === "overview" ? base : `${base}?tab=${encodeURIComponent(next)}`);
        return;
      }
      setWebTab(next);
    },
    [setLocation],
  );

  const handleLogout = useCallback(async () => {
    try {
      const token = localStorage.getItem('authToken');
      if (token) {
        try {
          await fetch(`${API_BASE_URL}/api/auth/logout`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json',
            },
          });
        } catch {
          /* ignore */
        }
      }
    } finally {
      localStorage.removeItem('authToken');
      localStorage.removeItem('user');
      window.location.href = '/signin';
    }
  }, []);

  // Show loading state while checking authentication
  if (isLoading) {
    return <VdLoading className="min-h-screen items-center" />;
  }

  // Redirect if not authenticated
  if (!isAuthenticated) {
    return null;
  }

  const nonOverviewSections = (
    <>
      {activeTab === 'classes' && (
        <Suspense fallback={lazySectionFallback}>
          <ClassDashboard readOnly />
        </Suspense>
      )}
      {activeTab === 'teachers' && (
        <Suspense fallback={lazySectionFallback}>
          <TeacherManagement />
        </Suspense>
      )}
      {activeTab === 'periods' && (
        <Suspense fallback={lazySectionFallback}>
          <PeriodManagement />
        </Suspense>
      )}
      {activeTab === 'learning-paths' && (
        <Suspense fallback={lazySectionFallback}>
          <AdminLearningPaths />
        </Suspense>
      )}
      {activeTab === 'eduott' && (
        <Suspense fallback={lazySectionFallback}>
          <AdminEduOTT />
        </Suspense>
      )}
      {activeTab === 'calendar' && (
        <Suspense fallback={lazySectionFallback}>
          <AdminCalendar />
        </Suspense>
      )}
      {activeTab === 'timetable' && (
        <Suspense fallback={lazySectionFallback}>
          <TimetableManagement />
        </Suspense>
      )}
      {activeTab === 'account' && (
        <VdPage className="pb-8 pt-4">
          <VdPageHeader
            title="Account"
            subtitle={userData?.schoolName || userData?.fullName || 'School admin'}
            size="md"
          />
          <ChangePasswordCard />
        </VdPage>
      )}
    </>
  );

  if (DESKTOP_APP) {
    return (
      <div key={activeTab}>
        {activeTab === 'overview' ? (
          <Suspense fallback={desktopLazyFallback}>
            <AdminHomeMobile
              key="admin-home"
              schoolName={userData?.schoolName}
              fullName={userData?.fullName}
              onNavigate={navigateTab}
              onLogout={handleLogout}
            />
          </Suspense>
        ) : (
          <Suspense
            fallback={
              activeTab === 'learning-paths' ? desktopProgramsFallback : desktopLazyFallback
            }
          >
            {activeTab === 'account' ? (
            <AccountScreenMobile
              name={userData?.schoolName || userData?.fullName}
              email={userData?.email}
              roleLabel="School admin"
              onLogout={handleLogout}
              showUsage
              ottAudience="admin"
              omrResultsHref="/admin/omr-results"
              omrLeaderboardHref="/admin/omr-leaderboard"
            />
          ) : activeTab === 'learning-paths' ? (
            <AdminLearningPathsStreaming />
          ) : activeTab === 'teachers' ? (
            <AdminTeachersMobile />
          ) : activeTab === 'periods' ? (
            <PeriodsListMobile role="admin" />
          ) : (
            <div className="vd-content px-4 pb-8 pt-4 sm:px-6">{nonOverviewSections}</div>
          )}
          </Suspense>
        )}
      </div>
    );
  }

  return (
    <PremiumDashboardShell
      subtitle="School Admin"
      navItems={adminNavItems}
      activeId={activeTab}
      onNavChange={navigateTab}
      onLogout={handleLogout}
      userName={userData?.schoolName || userData?.fullName}
      userEmail={userData?.email}
      sidebarPosition="right"
      hideMobileNav
      className="sa-premium-shell"
      contentMaxWidth={activeTab === 'periods' || activeTab === 'eduott' ? 'wide' : 'centered'}
      mainClassName={
        activeTab === 'eduott'
          ? 'viswam-premium-main-cinema'
          : activeTab === 'periods'
            ? '!max-w-none'
            : undefined
      }
    >
          {activeTab === 'overview' && (
            <Suspense fallback={lazySectionFallback}>
              <AdminHomeMobile
                schoolName={userData?.schoolName}
                fullName={userData?.fullName}
                onNavigate={navigateTab}
                onLogout={handleLogout}
                embedded
              />
            </Suspense>
          )}
          {nonOverviewSections}
    </PremiumDashboardShell>
  );
};

export default AdminDashboard;
