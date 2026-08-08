import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import { useAuth } from '@/src/lib/auth';
import {
  configureForegroundNotificationHandler,
  registerPushTokenWithBackend,
} from '@/src/lib/push-notifications';

/**
 * Registers the device for OS push when a student/teacher session is active.
 * Shows system notifications (not in-app only).
 */
export function PushNotificationsBootstrap() {
  const { user, loading } = useAuth();
  const registeredForUser = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web') return;
    void configureForegroundNotificationHandler();
  }, []);

  useEffect(() => {
    if (loading || Platform.OS === 'web') return;
    if (!user || !['student', 'teacher', 'admin'].includes(user.role)) {
      registeredForUser.current = null;
      return;
    }

    const userKey = `${user.role}:${user.id || user._id || ''}`;
    if (registeredForUser.current === userKey) return;

    let cancelled = false;
    const run = async () => {
      try {
        const ok = await registerPushTokenWithBackend();
        if (!cancelled && ok) registeredForUser.current = userKey;
      } catch (err) {
        console.warn('[push] register failed:', err);
      }
    };

    void run();

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void run();
    });

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, [user, loading]);

  return null;
}
