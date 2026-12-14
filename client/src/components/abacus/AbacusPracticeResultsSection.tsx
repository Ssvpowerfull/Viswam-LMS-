import { useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { LoadError } from '@/components/LoadError';
import { loadErrorMessage } from '@/lib/http-error';
import { fetchAbacusPracticeResults, type AbacusPracticeResult } from '@/lib/abacus-api';
import { formatAbacusPracticeMode, formatAbacusResultMeta } from '@/lib/abacus-practice-labels';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

type Role = 'student' | 'teacher';

function practiceHrefForMode(role: Role, mode: string): string {
  const routes = role === 'teacher' ? LMS_ABACUS_ROUTES.teacher : LMS_ABACUS_ROUTES.student;
  if (mode === 'physical-practice') return routes.practicePhysical;
  if (mode === 'assessment' && role === 'student') return routes.practiceAssessment;
  return routes.practiceDigital;
}

function actionLabelForMode(mode: string): string {
  if (mode === 'assessment') return 'Take again';
  if (mode === 'physical-practice') return 'Practice again';
  return 'Practice again';
}

function resolveRole(pathname: string, roleProp?: Role): Role {
  if (roleProp) return roleProp;
  if (pathname.startsWith('/teacher/abacus')) return 'teacher';
  return 'student';
}

/** Practice/assessment history for the signed-in user (not student roster results). */
export function AbacusPracticeResultsSection({
  role: roleProp,
}: {
  role?: Role;
  /** @deprecated All results are shown; kept for call-site compatibility. */
  limit?: number;
}) {
  const [pathname] = useLocation();
  const role = resolveRole(pathname, roleProp);
  const [rows, setRows] = useState<AbacusPracticeResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError('');
    fetchAbacusPracticeResults()
      .then((data) => {
        if (cancelled) return;
        const own = (Array.isArray(data) ? data : []).filter((row) => !row.studentId && !row.studentName);
        setRows(own);
      })
      .catch((err) => {
        if (cancelled) return;
        setRows([]);
        setLoadError(loadErrorMessage(err, 'your results'));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  return (
    <section id="practice-results" className="w-full scroll-mt-24">
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-4 py-3 sm:px-5 lg:px-6">
          <h2 className="text-lg font-bold text-[#0b1f3a]">My results</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            Scores from practice and assessment sessions on this account.
          </p>
        </div>

        {loading ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500 sm:px-5 lg:px-6">Loading results…</p>
        ) : null}

        {!loading && loadError ? (
          <div className="px-4 py-6 sm:px-5 lg:px-6">
            <LoadError message={loadError} onRetry={() => setReloadKey((k) => k + 1)} />
          </div>
        ) : null}

        {!loading && !loadError && rows.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-slate-500 sm:px-5 lg:px-6">
            No results yet. Finish a practice session to see scores here.
          </p>
        ) : null}

        {!loading && rows.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {rows.map((item) => {
              const href = practiceHrefForMode(role, item.mode);
              const label = actionLabelForMode(item.mode);
              return (
                <li
                  key={item.id}
                  className="flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5 lg:px-6"
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-base font-bold text-[#0b1f3a] sm:text-lg">
                      {item.score} / {item.total}
                    </p>
                    <p className="text-sm text-slate-600">
                      {formatAbacusPracticeMode(item.mode)} ·{' '}
                      {formatAbacusResultMeta(item.category, item.level_name)}
                    </p>
                    <p className="text-xs text-slate-400">
                      {new Date(item.created_at).toLocaleString()}
                      {item.time_taken != null && item.time_taken > 0
                        ? ` · ${Math.floor(item.time_taken / 60)}m ${item.time_taken % 60}s`
                        : ''}
                    </p>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    className="shrink-0 rounded-full bg-emerald-600 px-4 font-semibold hover:bg-emerald-700"
                    asChild
                  >
                    <Link href={href}>{label}</Link>
                  </Button>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    </section>
  );
}
