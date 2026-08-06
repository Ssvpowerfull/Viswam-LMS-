import { useState, useEffect } from 'react';
import { Link, useLocation } from 'wouter';
import { KeyRound, LogOut, BookOpen, BarChart3, FileText, School } from 'lucide-react';
import { AbacusModuleLayout } from '@/components/abacus/AbacusModuleLayout';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { usePageTitle } from '@/hooks/use-page-title';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { withFromAccount } from '@/lib/account-navigation';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';
import { formatAbacusAccessDisplay, formatAbacusCeilingLabel } from '@/lib/abacus-access';
import { abacusLogout } from '@/lib/abacus-logout';
import { getUser } from '@/lib/auth-utils';
import { hasViswamAccess, viswamDashboardPath } from '@/lib/product-access';
import { installAbacusBrowserApi } from '@/lib/abacus-browser-api';

export default function AbacusProfilePage() {
  usePageTitle('Account');
  const { profile } = useAbacusPortal({ strict: false });
  const [, setLocation] = useLocation();
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const viswamUser = getUser();
  const canViswam = hasViswamAccess(viswamUser);
  const isStudent = profile?.user.role !== 'teacher';

  useEffect(() => {
    installAbacusBrowserApi();
  }, []);

  async function onPasswordSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage('');
    setError('');
    const form = e.currentTarget;
    const oldPassword = (form.elements.namedItem('oldPassword') as HTMLInputElement).value;
    const newPassword = (form.elements.namedItem('newPassword') as HTMLInputElement).value;
    try {
      await window.AbacusAPI!.fetch('/portal/change-password', {
        method: 'POST',
        body: JSON.stringify({ oldPassword, newPassword }),
      });
      setMessage('Password updated successfully.');
      form.reset();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed');
    }
  }

  const displayName = profile?.user.fullName || 'User';
  const loginId = profile?.user.email || '';
  const schoolName = profile?.school?.name;
  const ceiling = profile
    ? formatAbacusCeilingLabel(profile.user.category, profile.user.level)
    : '—';
  const access = profile
    ? formatAbacusAccessDisplay(
        profile.user.accessSummary,
        profile.user.category,
        profile.user.level,
      )
    : '—';

  return (
    <AbacusModuleLayout title="Account" wide>
      <div className="mx-auto max-w-lg space-y-5">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-emerald-100 text-lg font-bold text-emerald-800">
              {displayName
                .split(/\s+/)
                .slice(0, 2)
                .map((p) => p[0]?.toUpperCase() || '')
                .join('')}
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-bold text-slate-900">{displayName}</p>
              {loginId ? <p className="truncate text-sm text-slate-500">{loginId}</p> : null}
              {schoolName ? <p className="text-sm text-slate-500">{schoolName}</p> : null}
              <span className="mt-2 inline-block rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-emerald-700">
                {isStudent ? 'Abacus Student' : 'Abacus Teacher'}
              </span>
            </div>
          </div>
          {profile ? (
            <dl className="mt-4 space-y-2 border-t border-slate-100 pt-4 text-sm">
              <div className="flex justify-between gap-3">
                <dt className="text-slate-500">Assigned up to</dt>
                <dd className="font-semibold text-slate-900 text-right">{ceiling}</dd>
              </div>
              {access && access !== ceiling ? (
                <div className="flex justify-between gap-3">
                  <dt className="shrink-0 text-slate-500">Unlocked</dt>
                  <dd className="font-semibold text-slate-900 text-right">{access}</dd>
                </div>
              ) : null}
              {profile.user.className ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">Class</dt>
                  <dd className="font-semibold text-slate-900">{profile.user.className}</dd>
                </div>
              ) : null}
              {profile.school?.schoolCode ? (
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">School code</dt>
                  <dd className="font-semibold text-slate-900">{profile.school.schoolCode}</dd>
                </div>
              ) : null}
            </dl>
          ) : null}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="flex items-center gap-2 text-base font-bold text-slate-900">
            <KeyRound className="h-4 w-4" />
            Update password
          </h2>
          <form className="mt-4 space-y-3" onSubmit={onPasswordSubmit}>
            <Input name="oldPassword" type="password" placeholder="Current password" required />
            <Input name="newPassword" type="password" placeholder="New password (min 6 chars)" required />
            <Button type="submit" className="w-full bg-emerald-600 hover:bg-emerald-700">
              Update password
            </Button>
          </form>
          {message ? <p className="mt-3 text-sm text-green-700">{message}</p> : null}
          {error ? <p className="mt-3 text-sm text-red-600">{error}</p> : null}
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm divide-y divide-slate-100">
          {canViswam ? (
            <button
              type="button"
              className="flex w-full items-center gap-3 px-5 py-4 text-left hover:bg-slate-50"
              onClick={() => setLocation(viswamDashboardPath(viswamUser?.role))}
            >
              <School className="h-5 w-5 text-emerald-600" />
              <span className="font-semibold text-slate-900">Viswam LMS</span>
            </button>
          ) : null}
          {!isStudent ? (
            <Link
              href={withFromAccount(`${ABACUS_ROUTES.teacherDashboard}?tab=students`)}
              className="flex items-center gap-3 px-5 py-4 hover:bg-slate-50"
            >
              <FileText className="h-5 w-5 text-emerald-600" />
              <div className="min-w-0 flex-1">
                <span className="block font-semibold text-slate-900">Student Reports</span>
                <span className="block text-xs text-slate-500">
                  View practice and assessment reports
                </span>
              </div>
            </Link>
          ) : null}
          <Link
            href={withFromAccount(ABACUS_ROUTES.resultsHistory)}
            className="flex items-center gap-3 px-5 py-4 hover:bg-slate-50"
          >
            <BarChart3 className="h-5 w-5 text-emerald-600" />
            <div className="min-w-0 flex-1">
              <span className="block font-semibold text-slate-900">My Results</span>
              <span className="block text-xs text-slate-500">
                Your practice and assessment scores
              </span>
            </div>
          </Link>
          <Link href={ABACUS_ROUTES.about} className="flex items-center gap-3 px-5 py-4 hover:bg-slate-50">
            <BookOpen className="h-5 w-5 text-emerald-600" />
            <span className="font-semibold text-slate-900">About Abacus</span>
          </Link>
          <button
            type="button"
            className="flex w-full items-center gap-3 px-5 py-4 text-left text-red-600 hover:bg-red-50"
            onClick={() => void abacusLogout()}
          >
            <LogOut className="h-5 w-5" />
            <span className="font-semibold">Sign out</span>
          </button>
        </div>
      </div>
    </AbacusModuleLayout>
  );
}
