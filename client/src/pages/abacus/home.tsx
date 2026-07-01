import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { AbacusDashboardSkeleton } from '@/components/abacus/AbacusPortalShell';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';

/** Legacy `/abacus/home` — redirects to digital practice for all roles. */
export default function AbacusHomePage() {
  usePageTitle('Abacus Home');
  const { loading, profile } = useAbacusPortal({ strict: false });
  const [, setLocation] = useLocation();

  useEffect(() => {
    if (!loading && profile) {
      setLocation(ABACUS_ROUTES.practice);
    }
  }, [loading, profile, setLocation]);

  return (
    <div className="min-h-screen p-4 sm:p-6">
      <AbacusDashboardSkeleton />
    </div>
  );
}
