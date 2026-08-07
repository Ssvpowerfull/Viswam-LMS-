import { Link, useLocation } from 'wouter';
import { Button } from '@/components/ui/button';
import { AbacusQuestionText } from '@/components/abacus/AbacusQuestionText';
import {
  PHYSICAL_PRACTICE_LABEL,
  formatAbacusResultMeta,
  practiceModeLabel,
  scoreAbacusAnswer,
  type PracticeMode,
} from '@/lib/abacus-practice-utils';
import type { AbacusQuestionItem } from '@/lib/abacus-api';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';
import { withFromAccount } from '@/lib/account-navigation';
import { LMS_ABACUS_ROUTES } from '@/lib/lms-abacus-routes';

type Props = {
  mode: PracticeMode;
  score: number;
  total: number;
  category: string;
  levelName: string;
  timeTakenSec: number;
  questions: AbacusQuestionItem[];
  userAnswers: number[];
  saveError?: string;
  schoolName?: string;
  onRetry: () => void;
  /** Override for "View all results" — defaults to Account → My Results. */
  resultsHref?: string;
};

function formatTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
}

function resolveResultsHref(pathname: string, override?: string): string {
  if (override) return override;
  if (pathname.startsWith('/teacher/abacus')) {
    return withFromAccount(LMS_ABACUS_ROUTES.teacher.practiceResults);
  }
  if (pathname.startsWith('/student/abacus')) {
    return withFromAccount(LMS_ABACUS_ROUTES.student.practiceResults);
  }
  // Standalone Abacus portal — results live under Account.
  return withFromAccount(ABACUS_ROUTES.resultsHistory);
}

export function AbacusSessionResultView({
  mode,
  score,
  total,
  category,
  levelName,
  timeTakenSec,
  questions,
  userAnswers,
  saveError,
  schoolName,
  onRetry,
  resultsHref: resultsHrefProp,
}: Props) {
  const [pathname] = useLocation();
  const resultsHref = resolveResultsHref(pathname, resultsHrefProp);
  const isAssessment = mode === 'assessment';
  const isPhysical = mode === 'physical-practice';
  const title = isAssessment
    ? 'Assignment Results'
    : isPhysical
      ? `${PHYSICAL_PRACTICE_LABEL} Results`
      : 'Result Sheet';

  return (
    <div className="w-full space-y-6 pb-10">
      <div>
        <h1 className="abacus-q-number text-2xl font-bold">{title}</h1>
        {schoolName ? <p className="mt-1 text-sm text-slate-600">{schoolName}</p> : null}
      </div>

      <div className="abacus-light-surface rounded-xl border border-slate-200 p-6 text-center shadow-sm">
        <p
          className={`text-xs font-bold uppercase ${isAssessment ? 'text-red-600' : 'text-emerald-700'}`}
        >
          {isAssessment ? 'Assignment Test' : practiceModeLabel(mode)}
        </p>
        <p className="abacus-q-number mt-2 text-2xl font-extrabold">
          Total marks: {score} / {total}
        </p>
        <p className="mt-1 text-sm text-slate-600">{formatAbacusResultMeta(category, levelName)}</p>
        {timeTakenSec > 0 ? (
          <p className="mt-1 text-sm text-slate-600">Time taken: {formatTime(timeTakenSec)}</p>
        ) : null}
        {saveError ? (
          <p className="mt-3 text-sm text-red-600">{saveError}</p>
        ) : (
          <p className="mt-3 text-xs font-semibold text-emerald-700">Result saved</p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
        {questions.map((q, i) => {
          const correct = Number(q.total);
          const user = userAnswers[i];
          const ok = user != null && !Number.isNaN(user) && scoreAbacusAnswer(user, correct);
          return (
            <div
              key={`${q.index}-${i}`}
              className="abacus-light-surface flex min-h-[120px] min-w-0 flex-col justify-between rounded-xl border border-slate-200 p-3"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="abacus-q-label text-[10px] font-bold">Question {i + 1}</span>
                <span className={`text-sm font-extrabold ${ok ? 'text-emerald-600' : 'text-red-600'}`}>
                  {user == null ? '—' : ok ? '✔' : '✘'}
                </span>
              </div>
              <div className="mb-2 flex-grow">
                <AbacusQuestionText question={q} variant="compact" />
              </div>
              <p className="abacus-on-light-card-text text-xs font-medium">Your: {user ?? '—'}</p>
              <p className="abacus-on-light-card-text text-xs font-medium">Ans: {correct}</p>
            </div>
          );
        })}
      </div>

      <div className="flex flex-col gap-2 sm:flex-row">
        <Button type="button" className="rounded-full bg-emerald-600 hover:bg-emerald-700" onClick={onRetry}>
          {isAssessment
            ? 'Take another assignment'
            : isPhysical
              ? `${PHYSICAL_PRACTICE_LABEL} again`
              : 'Practice again'}
        </Button>
        <Button type="button" variant="outline" className="rounded-full" asChild>
          <Link href={resultsHref}>View all results</Link>
        </Button>
      </div>
    </div>
  );
}
