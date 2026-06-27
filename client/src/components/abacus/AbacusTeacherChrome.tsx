import { PremiumDashboardShell } from '@/components/layout/PremiumDashboardShell';
import { AbacusModeSubNav } from '@/components/abacus/AbacusModeSubNav';
import type { AbacusPortalProfile } from '@/lib/abacus-api';
import {
  ABACUS_TEACHER_MODE_NAV,
  abacusTeacherNavItems,
} from '@/lib/abacus-teacher-nav';
import { abacusLogout } from '@/lib/abacus-logout';
import { getUser } from '@/lib/auth-utils';
import { hasViswamAccess, switchToViswamPortal } from '@/lib/product-access';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { useLocation } from 'wouter';

type AbacusTeacherChromeProps = {
  activeId: string;
  profile: AbacusPortalProfile;
  children: React.ReactNode;
  wide?: boolean;
};

export function AbacusTeacherChrome({ activeId, profile, children, wide }: AbacusTeacherChromeProps) {
  const [, setLocation] = useLocation();
  const navItems = abacusTeacherNavItems(profile.user.isSchoolLogin === true);
  const canReturnToViswam = hasViswamAccess(getUser());

  return (
    <PremiumDashboardShell
      subtitle={profile.user.isSchoolLogin ? 'Abacus School' : 'Abacus Teacher'}
      navItems={navItems}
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
      contentMaxWidth={wide ? 'wide' : 'centered'}
      mobileNavItems={navItems}
      hideMobileNav={isDesktopApp()}
    >
      {profile.school?.name ? (
        <p className="-mt-2 mb-2 text-sm font-medium text-slate-600">{profile.school.name}</p>
      ) : null}
      <AbacusModeSubNav items={ABACUS_TEACHER_MODE_NAV} activeId={activeId} />
      {children}
    </PremiumDashboardShell>
  );
}
