import { PremiumDashboardShell } from '@/components/layout/PremiumDashboardShell';
import type { AbacusPortalProfile } from '@/lib/abacus-api';
import { abacusTeacherNavItems } from '@/lib/abacus-teacher-nav';
import { abacusLogout } from '@/lib/abacus-logout';
import { getUser } from '@/lib/auth-utils';
import { hasViswamAccess, viswamDashboardPath } from '@/lib/product-access';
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
          ? () => setLocation(viswamDashboardPath(profile.user.role))
          : undefined
      }
      userName={profile.user.fullName}
      userEmail={profile.user.email}
      contentMaxWidth={wide ? 'wide' : 'centered'}
      mobileNavItems={navItems}
    >
      {children}
    </PremiumDashboardShell>
  );
}
