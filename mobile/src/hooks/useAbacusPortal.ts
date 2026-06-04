import { useCallback, useEffect, useState } from 'react';
import {
  clearAbacusAuthSession,
  isAbacusAuthErrorMessage,
} from '@/src/lib/abacus-api';
import { fetchAbacusPortalMe } from '@/src/lib/abacus/portal';
import type { AbacusPortalProfile } from '@/src/lib/abacus/types';

export function useAbacusPortal() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<AbacusPortalProfile | null>(null);
  const [error, setError] = useState('');
  const [authExpired, setAuthExpired] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    setAuthExpired(false);
    try {
      const data = await fetchAbacusPortalMe();
      setProfile(data);
    } catch (err) {
      setProfile(null);
      const message = err instanceof Error ? err.message : 'Failed to load profile';
      if (isAbacusAuthErrorMessage(message)) {
        await clearAbacusAuthSession();
        setAuthExpired(true);
        setError(
          'Session expired or invalid. Log out and sign in again with your Abacus username (e.g. school code + student number).',
        );
      } else {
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
