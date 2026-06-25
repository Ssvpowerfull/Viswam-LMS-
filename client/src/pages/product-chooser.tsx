import { useEffect } from 'react';
import { useLocation } from 'wouter';
import { getUser } from '@/lib/auth-utils';
import { resolvePostLoginPath } from '@/lib/product-access';

/** Legacy route — always send users to their default dashboard. */
export default function ProductChooserPage() {
  const [, setLocation] = useLocation();
  const user = getUser();

  useEffect(() => {
    if (!user) {
      setLocation('/');
      return;
    }
    setLocation(resolvePostLoginPath(user));
  }, [setLocation, user]);

  return null;
}
