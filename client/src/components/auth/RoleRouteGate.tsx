import { useEffect, useState } from 'react';
import { useLocation } from 'wouter';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { verifyAuthSession, type VerifiedSession } from '@/lib/auth-session';
import { decideRouteAccess, requiredRoleForPath } from '@/lib/route-roles';

/**
 * HUI-012: /super-admin, /admin and /teacher pages render only after /api/auth/me confirms the
 * role. No session → sign-in; wrong role → that role's own home; server unreachable → Retry.
 */
export function RoleRouteGate({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useLocation();
  const required = requiredRoleForPath(location);
  const [checked, setChecked] = useState<{ role: string; session: VerifiedSession } | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setChecked(null);
    if (!required) return;
    let cancelled = false;
    void verifyAuthSession().then((session) => {
      if (!cancelled) setChecked({ role: required, session });
    });
    return () => {
      cancelled = true;
    };
  }, [required, attempt]);

  const session = checked && checked.role === required ? checked.session : null;
  const access =
    required && session && session.status !== 'error'
      ? decideRouteAccess(location, session.status === 'ok' ? session.user : null)
      : null;
  const redirectTo = access?.kind === 'redirect' ? access.to : null;

  useEffect(() => {
    if (redirectTo) setLocation(redirectTo, { replace: true });
  }, [redirectTo, setLocation]);

  if (!required || access?.kind === 'allow') return <>{children}</>;

  if (session?.status === 'error') {
    return (
      <div role="alert" className="flex min-h-[50vh] flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm text-[var(--text-secondary)]">
          We couldn't confirm your sign-in. Check your connection and try again.
        </p>
        <Button onClick={() => setAttempt((n) => n + 1)}>Retry</Button>
      </div>
    );
  }

  return (
    <div role="status" className="flex min-h-[50vh] items-center justify-center gap-2 text-sm text-[var(--text-secondary)]">
      <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
      Checking access…
    </div>
  );
}
