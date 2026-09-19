import { useEffect } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Redirect, useLocation } from 'wouter';
import { AbacusModeSubNav } from '@/components/abacus/AbacusModeSubNav';
import { Button } from '@/components/ui/button';
import { AbacusDashboardSkeleton } from '@/components/abacus/AbacusPortalShell';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import {
  ABACUS_STUDENT_LMS_MODE_NAV,
  ABACUS_TEACHER_LMS_MODE_NAV,
  abacusStudentLmsNavActiveId,
  abacusTeacherLmsNavActiveId,
} from '@/lib/abacus-lms-nav';
import { shouldShowAbacusModeSubNav } from '@/lib/abacus-mode-nav';
import { abacusPageBg } from '@/lib/abacus-theme';
import { pageTitle } from '@/lib/brand';
import { lmsAbacusHubPath } from '@/lib/lms-abacus-navigation';
import {
  isLmsAbacusEmbed,
  getAvailableProducts,
  showStudentLmsAbacusFeatures,
  showTeacherLmsAbacusFeatures,
} from '@/lib/product-access';
import { getUser } from '@/lib/auth-utils';

type LmsAbacusRole = 'student' | 'teacher' | 'admin';

type Props = {
  title: string;
  children: React.ReactNode;
  wide?: boolean;
  /**
   * Edge-to-edge content (no max-width column) — use for Tutorial / Physical practice /
   * school-admin Abacus so the desktop viewport is filled instead of a centered card.
   */
  fullBleed?: boolean;
  requiredRole: LmsAbacusRole;
  backHref?: string;
  backLabel?: string;
  showModeSubNav?: boolean;
  /** Hide page chrome (back/title) when children provide their own fullscreen UI. */
  hideChrome?: boolean;
};

export function LmsAbacusModuleLayout({
  title,
  children,
  wide,
  fullBleed,
  requiredRole,
  backHref,
  backLabel = 'Back to Abacus',
  showModeSubNav = true,
  hideChrome = false,
}: Props) {
  const isAdmin = requiredRole === 'admin';
  const { loading, profile, error } = useAbacusPortal({
    role: isAdmin ? 'teacher' : requiredRole,
    strict: !isAdmin,
  });
  const [pathname, setLocation] = useLocation();
  const user = getUser();
  const allowed = isAdmin
    ? user?.role === 'admin' && getAvailableProducts(user).abacus
    : requiredRole === 'teacher'
      ? showTeacherLmsAbacusFeatures(user)
      : showStudentLmsAbacusFeatures(user);

  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);

  if (!allowed || (!isAdmin && !isLmsAbacusEmbed(user))) {
    return (
      <Redirect
        href={
          isAdmin
            ? '/admin/dashboard'
            : requiredRole === 'teacher'
              ? '/teacher/dashboard?tab=content'
              : '/dashboard'
        }
      />
    );
  }

  if (!isAdmin && loading) {
    return (
      <div className="abacus-page-shell min-h-screen p-4 sm:p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  if (!isAdmin && error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm text-red-600">
        {error}
      </div>
    );
  }

  if (!isAdmin && !profile) {
    return (
      <div className="abacus-page-shell min-h-screen p-4 sm:p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  const activeId = isAdmin
    ? ''
    : requiredRole === 'teacher'
      ? abacusTeacherLmsNavActiveId(pathname)
      : abacusStudentLmsNavActiveId(pathname);
  const modeNav =
    requiredRole === 'teacher' ? ABACUS_TEACHER_LMS_MODE_NAV : ABACUS_STUDENT_LMS_MODE_NAV;
  const maxWidth = fullBleed ? 'max-w-none' : wide ? 'max-w-6xl' : 'max-w-3xl';
  const canShowModeNav = !isAdmin && showModeSubNav && shouldShowAbacusModeSubNav(activeId);

  if (hideChrome) {
    return (
      <div
        className="abacus-page-shell abacus-page-shell--viewport min-h-[100dvh]"
        style={{ backgroundColor: abacusPageBg() }}
      >
        {children}
      </div>
    );
  }

  return (
    <div
      className={`abacus-page-shell min-h-[100dvh] pb-28 ${fullBleed ? 'abacus-page-shell--viewport' : ''}`}
      style={{ backgroundColor: abacusPageBg() }}
    >
      <div
        className={`w-full px-4 py-4 sm:px-6 sm:py-6 ${maxWidth} ${fullBleed ? '' : 'mx-auto'}`}
      >
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mb-3 -ml-2"
          onClick={() => setLocation(backHref ?? lmsAbacusHubPath(requiredRole))}
        >
          <ArrowLeft className="mr-1 h-4 w-4" />
          {backLabel}
        </Button>
        <header className="mb-4">
          <p className="text-xs font-bold uppercase tracking-wide text-emerald-700">Abacus</p>
          <h1 className="text-2xl font-extrabold text-slate-900">{title}</h1>
          {profile?.school?.name ? (
            <p className="mt-1 text-sm text-slate-600">{profile.school.name}</p>
          ) : null}
        </header>
        {canShowModeNav ? <AbacusModeSubNav items={modeNav} activeId={activeId} /> : null}
        {children}
      </div>
    </div>
  );
}

/** @deprecated Use lmsAbacusHubPath from @/lib/lms-abacus-navigation */
export function lmsAbacusAboutBackPath(role: 'student' | 'teacher' | 'admin'): string {
  return lmsAbacusHubPath(role);
}
