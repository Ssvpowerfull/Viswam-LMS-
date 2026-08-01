import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import {
  fetchAbacusPortalMe,
  type AbacusPortalProfile,
} from '@/lib/abacus-api';
import {
  abacusDashboardPath,
  isAbacusPortalSession,
  staffDashboardPath,
} from '@/lib/abacus-auth';
import { abacusLogout } from '@/lib/abacus-logout';
import { getUser } from '@/lib/auth-utils';
import {
  enterAbacusPortal,
  hasAbacusAccess,
  isLmsAbacusEmbed,
  viswamDashboardPath,
} from '@/lib/product-access';
import { resolveAppLoginPath } from '@/lib/app-navigation';
import { isLmsAbacusPath } from '@/lib/lms-abacus-routes';

type UseAbacusPortalOptions = {
  role?: 'student' | 'teacher';
  /** When true (default), redirect if JWT role does not match `role`. */
  strict?: boolean;
};

function resolveAbacusFallbackPath(role?: string | null): string {
  const normalized = role || undefined;
  if (normalized === 'student' || normalized === 'teacher') {
    return viswamDashboardPath(normalized);
  }
  const staffPath = staffDashboardPath(role);
  return staffPath || resolveAppLoginPath();
}

export function useAbacusPortal({ role, strict = true }: UseAbacusPortalOptions = {}) {
  const [, setLocation] = useLocation();
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<AbacusPortalProfile | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;

    async function load() {
      const token = localStorage.getItem('authToken');
      if (!token) {
        setLocation(resolveAppLoginPath());
        return;
      }

      const pathname =
        typeof window !== 'undefined' ? window.location.pathname : '';
      const onStandaloneAbacusRoute = pathname.startsWith('/abacus');
      const onLmsAbacusRoute = isLmsAbacusPath(pathname);
      const user = getUser();

      if (onLmsAbacusRoute) {
        // School admin Abacus hub is LMS-embedded but has no portal profile.
        if (pathname.startsWith('/admin/abacus') && user?.role === 'admin') {
          if (!cancelled) setLoading(false);
          return;
        }
        if (!isLmsAbacusEmbed(user)) {
          setLocation(resolveAbacusFallbackPath(user?.role));
          return;
        }
      } else if (onStandaloneAbacusRoute) {
        if (!isAbacusPortalSession()) {
          if (hasAbacusAccess(user)) {
            enterAbacusPortal();
          } else {
            setLocation(resolveAbacusFallbackPath(user?.role));
            return;
          }
        }
      } else if (!isAbacusPortalSession()) {
        setLocation(resolveAbacusFallbackPath(user?.role));
        return;
      }

      try {
        const data = await fetchAbacusPortalMe();
        if (cancelled) return;

        if (strict && role && data.user.role !== role) {
          setLocation(abacusDashboardPath(data.user.role));
          return;
        }

        localStorage.setItem(
          'student',
          JSON.stringify({
            id: data.student.id,
            username: data.student.username,
            name: data.student.name,
            email: data.student.email,
            category: data.student.category,
            level: data.student.level,
            rank: data.student.rank,
            accessSummary: data.student.accessSummary,
            role: data.student.role,
          }),
        );

        setProfile(data);
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Failed to load profile');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    void load();
    return () => {
      cancelled = true;
    };
  }, [role, strict, setLocation]);

  return { loading, profile, error, logout: abacusLogout };
}
