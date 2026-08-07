import { PremiumDashboardShell } from '@/components/layout/PremiumDashboardShell';
import { AbacusModeSubNav } from '@/components/abacus/AbacusModeSubNav';
import type { AbacusPortalProfile } from '@/lib/abacus-api';
import {
  ABACUS_STUDENT_MODE_NAV,
  ABACUS_STUDENT_PRIMARY_NAV,
} from '@/lib/abacus-student-nav';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';
import { abacusLogout } from '@/lib/abacus-logout';
import { getUser } from '@/lib/auth-utils';
import { hasViswamAccess, switchToViswamPortal } from '@/lib/product-access';
import { shouldShowAbacusModeSubNav } from '@/lib/abacus-mode-nav';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { useLocation } from 'wouter';

type AbacusStudentChromeProps = {
  activeId: string;
  profile: AbacusPortalProfile;
  children: React.ReactNode;
  wide?: boolean;
};

export function AbacusStudentChrome({ activeId, profile, children, wide }: AbacusStudentChromeProps) {
  const [pathname, setLocation] = useLocation();
  const canReturnToViswam = hasViswamAccess(getUser());
  const isResultsPage =
    pathname === ABACUS_ROUTES.resultsHistory || pathname === ABACUS_ROUTES.practiceResults;

  return (
    <PremiumDashboardShell
      subtitle="Abacus Student"
      navItems={ABACUS_STUDENT_PRIMARY_NAV}
      activeId={activeId}
      onNavChange={() => {}}
      onLogout={abacusLogout}
      onOpenViswam={
        canReturnToViswam
          ? () => setLocation(switchToViswamPortal(profile.user.role))
          : undefined
      }
      userName={profile.user.fullName}
      userEmail={profile.user.email}
      contentMaxWidth={
        activeId === 'physical' ||
        activeId === 'digital' ||
        activeId === 'assessment' ||
        isResultsPage
          ? 'full'
          : wide
            ? 'wide'
            : 'centered'
      }
      mobileNavItems={ABACUS_STUDENT_PRIMARY_NAV}
      hideMobileNav={isDesktopApp()}
    >
      {profile.school?.name ? (
        <p className="-mt-2 mb-2 text-sm font-medium text-slate-600">{profile.school.name}</p>
      ) : null}
      {shouldShowAbacusModeSubNav(activeId) ? (
        <AbacusModeSubNav items={ABACUS_STUDENT_MODE_NAV} activeId={activeId} />
      ) : null}
      {children}
    </PremiumDashboardShell>
  );
}
