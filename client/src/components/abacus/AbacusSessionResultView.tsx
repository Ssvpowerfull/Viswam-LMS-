import { Link } from 'wouter';
import { Button } from '@/components/ui/button';
import { AbacusQuestionText } from '@/components/abacus/AbacusQuestionText';
import {
  PHYSICAL_PRACTICE_LABEL,
  formatAbacusLevelLabel,
  formatAbacusResultMeta,
  practiceModeLabel,
  scoreAbacusAnswer,
  type PracticeMode,
} from '@/lib/abacus-practice-utils';
import type { AbacusQuestionItem } from '@/lib/abacus-api';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';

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
};

function formatTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}m ${s}s`;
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
}: Props) {
  const isAssessment = mode === 'assessment';
  const isPhysical = mode === 'physical-practice';
  const title = isAssessment
    ? 'Assignment Results'
    : isPhysical
      ? `${PHYSICAL_PRACTICE_LABEL} Results`
      : 'Result Sheet';

  const levelLabel = formatAbacusLevelLabel(category, levelName) || String(levelName || '').trim();

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="text-2xl font-bold text-[#0b1f3a]">{title}</h1>
        {schoolName ? <p className="mt-1 text-sm text-slate-600">{schoolName}</p> : null}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-6 text-center shadow-sm">
        <p
          className={`text-xs font-bold uppercase ${isAssessment ? 'text-red-600' : 'text-emerald-700'}`}
        >
          {isAssessment ? 'Assignment Test' : practiceModeLabel(mode)}
        </p>
        <p className="mt-2 text-2xl font-extrabold text-[#0b1f3a]">
          Total marks: {score} / {total}
        </p>
        <p className="mt-1 text-sm text-slate-600">{formatAbacusResultMeta(category, levelName)}</p>
        {levelLabel ? (
          <p className="mt-1 text-base font-semibold text-[#0b1f3a]">Level: {levelLabel}</p>
        ) : null}
        {timeTakenSec > 0 ? (
          <p className="mt-1 text-sm text-slate-600">Time taken: {formatTime(timeTakenSec)}</p>
        ) : null}
        {saveError ? (
          <p className="mt-3 text-sm text-red-600">{saveError}</p>
        ) : (
          <p className="mt-3 text-xs font-semibold text-emerald-700">Result saved</p>
        )}
      </div>

      <div className="flex flex-wrap gap-2.5">
        {questions.map((q, i) => {
          const correct = Number(q.total);
          const user = userAnswers[i];
          const ok = user != null && !Number.isNaN(user) && scoreAbacusAnswer(user, correct);
          return (
            <div
              key={`${q.index}-${i}`}
              className="flex min-h-[120px] w-[48%] min-w-[148px] flex-1 flex-col justify-between rounded-xl border border-slate-200 bg-white p-3"
            >
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[10px] font-bold text-slate-500">Question {i + 1}</span>
                <span className={`text-sm font-extrabold ${ok ? 'text-emerald-600' : 'text-red-600'}`}>
                  {user == null ? '—' : ok ? '✔' : '✘'}
                </span>
              </div>
              <div className="mb-2 flex-grow">
                <AbacusQuestionText question={q} variant="compact" />
              </div>
              <p className="text-xs text-slate-800">Your: {user ?? '—'}</p>
              <p className="text-xs text-slate-800">Ans: {correct}</p>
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
          <Link href={`${ABACUS_ROUTES.studentDashboard}?tab=results`}>View all results</Link>
        </Button>
      </div>
    </div>
  );
}
