import { useCallback, useEffect, useState } from 'react';
import { fetchAbacusPortalMe } from '@/src/lib/abacus/portal';
import type { AbacusPortalProfile } from '@/src/lib/abacus/types';

export function useAbacusPortal() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<AbacusPortalProfile | null>(null);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await fetchAbacusPortalMe();
      setProfile(data);
    } catch (err) {
      setProfile(null);
      setError(err instanceof Error ? err.message : 'Failed to load profile');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { loading, profile, error, refresh };
}
