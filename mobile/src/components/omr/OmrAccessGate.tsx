import { useEffect, type ReactNode } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import { useAuth } from '@/src/lib/auth';
import { schoolHasOmrAccess } from '@/src/lib/product-access';

function homeFor(role?: string): '/teacher' | '/admin' | '/student' {
  if (role === 'teacher') return '/teacher';
  if (role === 'admin') return '/admin';
  return '/student';
}

/** Hides OMR screens from schools licensed only for EEL. */
export function OmrAccessGate({ children }: { children: ReactNode }) {
  const { user, loading } = useAuth();
  const allowed = !loading && !!user && schoolHasOmrAccess(user);

  useEffect(() => {
    if (loading || !user) return;
    if (!schoolHasOmrAccess(user)) router.replace(homeFor(user.role));
  }, [loading, user]);

  if (!allowed) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }
  return <>{children}</>;
}
