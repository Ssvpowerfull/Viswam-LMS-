import { PremiumDashboardShell } from '@/components/layout/PremiumDashboardShell';
import { AbacusModeSubNav } from '@/components/abacus/AbacusModeSubNav';
import type { AbacusPortalProfile } from '@/lib/abacus-api';
import {
  ABACUS_TEACHER_MODE_NAV_WITH_TOOL,
  abacusTeacherNavItems,
} from '@/lib/abacus-teacher-nav';
import { shouldShowAbacusModeSubNav } from '@/lib/abacus-mode-nav';
import { abacusLogout } from '@/lib/abacus-logout';
import { getUser } from '@/lib/auth-utils';
import { hasViswamAccess, switchToViswamPortal } from '@/lib/product-access';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { useLocation, useSearch } from 'wouter';

type AbacusTeacherChromeProps = {
  activeId: string;
  profile: AbacusPortalProfile;
  children: React.ReactNode;
  wide?: boolean;
};

export function AbacusTeacherChrome({ activeId, profile, children, wide }: AbacusTeacherChromeProps) {
  const [, setLocation] = useLocation();
  const search = useSearch();
  const isSchoolLogin = profile.user.isSchoolLogin === true;
  const navItems = abacusTeacherNavItems(isSchoolLogin);
  const canReturnToViswam = hasViswamAccess(getUser());
  const displayName = isSchoolLogin
    ? profile.school?.name || profile.user.fullName
    : profile.user.fullName;
  const params = new URLSearchParams(search.startsWith('?') ? search.slice(1) : search);
  const isStudentsOrReports =
    activeId === 'students' || (activeId === 'profile' && params.get('tab') === 'students');

  return (
    <PremiumDashboardShell
      subtitle={isSchoolLogin ? 'Abacus School' : 'Abacus Teacher'}
      navItems={navItems}
      activeId={activeId}
      onNavChange={() => {}}
      onLogout={abacusLogout}
      onOpenViswam={
        canReturnToViswam
          ? () => setLocation(switchToViswamPortal(profile.user.role))
          : undefined
      }
      userName={displayName}
      userEmail={profile.user.email}
      contentMaxWidth={
        activeId === 'tool' ||
        activeId === 'physical' ||
        activeId === 'digital' ||
        isStudentsOrReports
          ? 'full'
          : wide
            ? 'wide'
            : 'centered'
      }
      mobileNavItems={navItems}
      hideMobileNav={isDesktopApp()}
    >
      {profile.school?.name && !isSchoolLogin ? (
        <p className="-mt-2 mb-2 text-sm font-medium text-slate-600">{profile.school.name}</p>
      ) : null}
      {shouldShowAbacusModeSubNav(activeId) ? (
        <AbacusModeSubNav items={ABACUS_TEACHER_MODE_NAV_WITH_TOOL} activeId={activeId} />
      ) : null}
      {children}
    </PremiumDashboardShell>
  );
}
