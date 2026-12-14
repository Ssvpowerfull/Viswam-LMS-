import { useEffect, useMemo, useState } from 'react';
import { LoadError } from '@/components/LoadError';
import { loadErrorMessage } from '@/lib/http-error';
import { Redirect, useLocation, useSearch } from 'wouter';
import {
  BookOpen,
  Trophy,
} from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { AbacusActionCard, AbacusStatCard } from '@/components/abacus/AbacusActionCard';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';
import { withFromAccount } from '@/lib/account-navigation';
import { AbacusStudentChrome } from '@/components/abacus/AbacusStudentChrome';
import {
  AbacusDashboardSkeleton,
  AbacusWelcomeBanner,
} from '@/components/abacus/AbacusPortalShell';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { formatAbacusAccessDisplay, formatAbacusCeilingLabel } from '@/lib/abacus-access';
import { abacusStudentDashboardTab, abacusStudentNavActiveId } from '@/lib/abacus-student-nav';
import {
  fetchAbacusPracticeResults,
  type AbacusPracticeResult,
} from '@/lib/abacus-api';

import { formatAbacusPracticeMode, formatAbacusResultMeta } from '@/lib/abacus-practice-labels';
import { getUser } from '@/lib/auth-utils';
import { isLmsAbacusEmbed } from '@/lib/product-access';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

function formatDate(value: string) {
  try {
    return new Date(value).toLocaleDateString(undefined, {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  } catch {
    return value;
  }
}

export default function AbacusStudentDashboard() {
  usePageTitle('Abacus Student');
  const { loading, profile, error } = useAbacusPortal({ role: 'student' });
  const [pathname] = useLocation();
  const search = useSearch();
  const [results, setResults] = useState<AbacusPracticeResult[]>([]);
  const [resultsLoading, setResultsLoading] = useState(true);
  const [resultsError, setResultsError] = useState('');
  const [resultsReload, setResultsReload] = useState(0);

  useEffect(() => {
    if (!profile) return;
    let cancelled = false;
    setResultsLoading(true);
    setResultsError('');
    fetchAbacusPracticeResults()
      .then((rows) => {
        if (!cancelled) setResults(rows);
      })
      .catch((err) => {
        if (cancelled) return;
        setResults([]);
        setResultsError(loadErrorMessage(err, 'your practice results'));
      })
      .finally(() => {
        if (!cancelled) setResultsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [profile, resultsReload]);

  const stats = useMemo(() => {
    const totalAttempts = results.length;
    const assessments = results.filter((r) => r.mode === 'assessment').length;
    const latest = results[0];
    const avgScore =
      totalAttempts > 0
        ? Math.round(
            results.reduce((sum, r) => sum + (r.total ? (r.score / r.total) * 100 : 0), 0) /
              totalAttempts,
          )
        : 0;
    return { totalAttempts, assessments, latest, avgScore };
  }, [results]);

  const user = getUser();
  if (isLmsAbacusEmbed(user)) {
    return <Redirect href={LMS_ABACUS_ROUTES.student.hub} />;
  }

  const activeTab = abacusStudentDashboardTab(pathname, search);
  const activeNavId = abacusStudentNavActiveId(pathname, search);

  // Results live under Account — send legacy ?tab=results deep links there.
  if (activeTab === 'results') {
    return <Redirect href={withFromAccount(ABACUS_ROUTES.resultsHistory)} />;
  }

  if (loading) {
    return (
      <div className="min-h-screen p-4 sm:p-6">
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  if (error) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-center text-sm text-red-600">
        {error}
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="min-h-screen p-4 sm:p-6">
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  const ceiling = formatAbacusCeilingLabel(profile.user.category, profile.user.level);
  const unlocked = formatAbacusAccessDisplay(
    profile.user.accessSummary,
    profile.user.category,
    profile.user.level,
  );

  return (
    <AbacusStudentChrome activeId={activeNavId} profile={profile}>
      <div className="space-y-6">
        <AbacusWelcomeBanner profile={profile} roleLabel="Student Portal" />

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <AbacusStatCard label="Assigned up to" value={ceiling} hint="Category & level ceiling" />
          {unlocked && unlocked !== ceiling ? (
            <AbacusStatCard
              label="Unlocked"
              value={unlocked}
              hint="All prior levels in the Abacus flow"
            />
          ) : null}
          <AbacusStatCard label="Total Attempts" value={resultsError ? '—' : stats.totalAttempts} hint="Practice & assessment" />
          <AbacusStatCard label="Assessments" value={resultsError ? '—' : stats.assessments} hint="Timed tests completed" />
          <AbacusStatCard label="Average Score" value={resultsError ? '—' : `${stats.avgScore}%`} hint="Across all sessions" />
          <AbacusStatCard
            label="Latest Score"
            value={
              stats.latest ? `${stats.latest.score}/${stats.latest.total}` : '—'
            }
            hint={resultsError ? 'Not loaded' : stats.latest ? formatAbacusPracticeMode(stats.latest.mode) : 'No attempts yet'}
          />
        </div>
        {resultsError ? <LoadError message={resultsError} onRetry={() => setResultsReload((n) => n + 1)} /> : null}

        <div className="grid gap-4 sm:grid-cols-2">
          <AbacusActionCard
            title="About Abacus"
            description="Learn parts, finger moves, and how mental math training works."
            icon={BookOpen}
            href={ABACUS_ROUTES.about}
            accent="gold"
          />
          <AbacusActionCard
            title="My Results"
            description="View practice and assessment scores in Account."
            icon={Trophy}
            href={withFromAccount(ABACUS_ROUTES.resultsHistory)}
            accent="emerald"
          />
        </div>

        {!resultsLoading && results.length > 0 ? (
          <Card className="border-slate-200/80 bg-white/90">
            <CardHeader className="pb-3">
              <CardTitle className="text-base font-semibold">Recent activity</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {results.slice(0, 3).map((item) => (
                <div
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-100 bg-slate-50/80 px-4 py-3"
                >
                  <div>
                    <p className="text-sm font-medium text-slate-900">
                      {formatAbacusPracticeMode(item.mode)} · {formatAbacusResultMeta(item.category, item.level_name)}
                    </p>
                    <p className="text-xs text-slate-500">{formatDate(item.created_at)}</p>
                  </div>
                  <Badge variant="secondary" className="bg-emerald-50 text-emerald-800">
                    {item.score}/{item.total}
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}
      </div>
    </AbacusStudentChrome>
  );
}
