import { useCallback, useEffect, useState } from 'react';
import {
  clearAbacusAuthSession,
  isAbacusAuthErrorMessage,
} from '@/src/lib/abacus-api';
import {
  fetchAbacusPortalMe,
  getCachedAbacusPortalProfile,
} from '@/src/lib/abacus/portal';
import type { AbacusPortalProfile } from '@/src/lib/abacus/types';

export function useAbacusPortal() {
  const cached = getCachedAbacusPortalProfile();
  const [loading, setLoading] = useState(!cached);
  const [profile, setProfile] = useState<AbacusPortalProfile | null>(cached ?? null);
  const [error, setError] = useState('');
  const [authExpired, setAuthExpired] = useState(false);

  const refresh = useCallback(async (opts?: { force?: boolean }) => {
    const warm = !opts?.force ? getCachedAbacusPortalProfile() : undefined;
    if (warm) {
      setProfile(warm);
      setLoading(false);
    } else {
      setLoading(true);
    }
    setError('');
    setAuthExpired(false);
    try {
      const data = await fetchAbacusPortalMe({ refresh: opts?.force });
      setProfile(data);
    } catch (err) {
      if (!warm) setProfile(null);
      const message = err instanceof Error ? err.message : 'Failed to load profile';
      if (isAbacusAuthErrorMessage(message)) {
        await clearAbacusAuthSession();
        setAuthExpired(true);
        setError(
          'Session expired or invalid. Log out and sign in again with your Abacus username (e.g. school code + student number).',
        );
      } else if (!warm) {
        setError(message);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { loading, profile, error, authExpired, refresh };
}
