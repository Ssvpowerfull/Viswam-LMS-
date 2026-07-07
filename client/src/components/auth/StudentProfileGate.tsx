import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { getAuthToken, getUser } from '@/lib/auth-utils';
import { API_BASE_URL } from '@/lib/api-config';
import { needsProfileCompletion, studentCompleteProfilePath } from '@/lib/product-access';

type StudentProfileGateProps = {
  children: React.ReactNode;
};

export function StudentProfileGate({ children }: StudentProfileGateProps) {
  const [location, setLocation] = useLocation();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    if (location === studentCompleteProfilePath()) {
      setReady(true);
      return;
    }

    const token = getAuthToken();
    const stored = getUser();
    if (!token) {
      setReady(true);
      return;
    }

    if (stored?.role && stored.role !== 'student') {
      setReady(true);
      return;
    }

    if (needsProfileCompletion(stored)) {
      setLocation(studentCompleteProfilePath());
      return;
    }

    void (async () => {
      try {
        const res = await fetch(`${API_BASE_URL}/api/auth/profile-status`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (data.firstLogin === true && data.profileCompleted !== true) {
          setLocation(studentCompleteProfilePath());
          return;
        }
      } catch {
        /* allow through on network error */
      }
      setReady(true);
    })();
  }, [location, setLocation]);

  if (!ready) return null;
  return <>{children}</>;
}
