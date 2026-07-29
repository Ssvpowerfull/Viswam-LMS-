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
  showStudentLmsAbacusFeatures,
  showTeacherLmsAbacusFeatures,
} from '@/lib/product-access';
import { getUser } from '@/lib/auth-utils';

type Props = {
  title: string;
  children: React.ReactNode;
  wide?: boolean;
  requiredRole: 'student' | 'teacher';
  backHref?: string;
  backLabel?: string;
  showModeSubNav?: boolean;
};

export function LmsAbacusModuleLayout({
  title,
  children,
  wide,
  requiredRole,
  backHref,
  backLabel = 'Back to Abacus',
  showModeSubNav = true,
}: Props) {
  const { loading, profile, error } = useAbacusPortal({ role: requiredRole, strict: true });
  const [pathname, setLocation] = useLocation();
  const user = getUser();
  const allowed =
    requiredRole === 'teacher'
      ? showTeacherLmsAbacusFeatures(user)
      : showStudentLmsAbacusFeatures(user);

  useEffect(() => {
    document.title = pageTitle(title);
  }, [title]);

  if (!allowed || !isLmsAbacusEmbed(user)) {
    return (
      <Redirect
        href={requiredRole === 'teacher' ? '/teacher/dashboard?tab=content' : '/dashboard'}
      />
    );
  }

  if (loading) {
    return (
      <div className="abacus-page-shell min-h-screen p-4 sm:p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm text-red-600">
        {error}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="abacus-page-shell min-h-screen p-4 sm:p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  const activeId =
    requiredRole === 'teacher'
      ? abacusTeacherLmsNavActiveId(pathname)
      : abacusStudentLmsNavActiveId(pathname);
  const modeNav =
    requiredRole === 'teacher' ? ABACUS_TEACHER_LMS_MODE_NAV : ABACUS_STUDENT_LMS_MODE_NAV;
  const maxWidth = wide ? 'max-w-6xl' : 'max-w-3xl';

  return (
    <div className="abacus-page-shell min-h-screen pb-28" style={{ backgroundColor: abacusPageBg() }}>
      <div className={`mx-auto w-full px-4 py-4 sm:px-6 sm:py-6 ${maxWidth}`}>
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
          {profile.school?.name ? (
            <p className="mt-1 text-sm text-slate-600">{profile.school.name}</p>
          ) : null}
        </header>
        {showModeSubNav && shouldShowAbacusModeSubNav(activeId) ? (
          <AbacusModeSubNav items={modeNav} activeId={activeId} />
        ) : null}
        {children}
      </div>
    </div>
  );
}

/** @deprecated Use lmsAbacusHubPath from @/lib/lms-abacus-navigation */
export function lmsAbacusAboutBackPath(role: 'student' | 'teacher'): string {
  return lmsAbacusHubPath(role);
}
