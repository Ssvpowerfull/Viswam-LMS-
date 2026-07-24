import { useEffect, useMemo, useState } from 'react';
import { Link } from 'wouter';
import { AbacusModuleLayout } from '@/components/abacus/AbacusModuleLayout';
import { Button } from '@/components/ui/button';
import { usePageTitle } from '@/hooks/use-page-title';
import {
  PHYSICAL_PRACTICE_LABEL,
  formatAbacusLevelLabel,
  formatAbacusResultMeta,
} from '@/lib/abacus-practice-labels';
import { formatAbacusQuestion } from '@/lib/abacus-practice-utils';
import type { AbacusQuestionItem } from '@/lib/abacus-api';
import { ABACUS_ROUTES, abacusPortalHomePath } from '@/lib/abacus-routes';
import { getUser } from '@/lib/auth-utils';
import { installAbacusBrowserApi } from '@/lib/abacus-browser-api';

type Problem = AbacusQuestionItem;

function clearResultStorage() {
  ['problems', 'answers', 'userAnswers', 'score', 'resultSaved', 'testStarted', 'questionSetId'].forEach((k) =>
    localStorage.removeItem(k),
  );
}

function readStoredLevelName(): string {
  const fromName = String(localStorage.getItem('levelName') || '').trim();
  const fromCode = String(localStorage.getItem('level') || '').trim();
  const pick = (v: string) => (v && !/^n\/?a$/i.test(v) ? v : '');
  return pick(fromName) || pick(fromCode);
}

function readStoredCategory(): string {
  const raw = String(localStorage.getItem('category') || '').trim();
  return raw && !/^n\/?a$/i.test(raw) ? raw : '';
}

export default function AbacusPracticeResultsPage() {
  usePageTitle('Result Sheet');
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const problems = useMemo(() => JSON.parse(localStorage.getItem('problems') || '[]') as Problem[], []);
  const answers = useMemo(() => JSON.parse(localStorage.getItem('answers') || '[]') as number[], []);
  const userAnswers = useMemo(() => JSON.parse(localStorage.getItem('userAnswers') || '[]') as number[], []);
  const score = localStorage.getItem('score') || '0';
  const mode = localStorage.getItem('mode') || 'practice';
  const timeTaken = Number(localStorage.getItem('timeTaken')) || 0;

  const student = useMemo(() => {
    try {
      return JSON.parse(localStorage.getItem('student') || 'null') as {
        category?: string;
        level?: string;
      } | null;
    } catch {
      return null;
    }
  }, []);

  const category = readStoredCategory() || String(student?.category || '').trim() || '—';
  const levelName =
    readStoredLevelName() || String(student?.level || '').trim() || '';
  const levelLabel = formatAbacusLevelLabel(category, levelName) || levelName;

  useEffect(() => {
    installAbacusBrowserApi();
    if (localStorage.getItem('resultSaved') === 'true' || mode === 'assessment') return;
    if (!answers.length) return;

    void (async () => {
      try {
        await window.AbacusAPI?.ensureSession();
        const sessionStudent = JSON.parse(localStorage.getItem('student') || 'null');
        if (!sessionStudent) {
          setSaveError('Sign in again to save this result.');
          return;
        }
        const resolvedLevel =
          levelName || String(sessionStudent.level || '').trim() || '';
        await window.AbacusAPI?.fetch('/portal/results', {
          method: 'POST',
          body: JSON.stringify({
            mode,
            category: category !== '—' ? category : sessionStudent.category,
            level_rank: Number(localStorage.getItem('levelRank')) || 0,
            level_name: resolvedLevel,
            score: Number(score),
            total: answers.length,
            time_taken: timeTaken || null,
            question_set_id: localStorage.getItem('questionSetId') || null,
          }),
        });
        localStorage.setItem('resultSaved', 'true');
        setSaved(true);
        setSaveError(null);
      } catch (err) {
        setSaveError(err instanceof Error ? err.message : 'Could not save result');
      }
    })();
  }, [answers.length, category, levelName, mode, score, timeTaken]);

  return (
    <AbacusModuleLayout page="results" title="Result Sheet" wide>
      <div className="text-center">
        <p className="text-sm font-semibold uppercase text-emerald-700">
          {mode === 'physical-practice' ? PHYSICAL_PRACTICE_LABEL : 'Practice Session'}
        </p>
        <h1 className="text-2xl font-bold text-[#0b1f3a]">
          Total Marks: {score} / {answers.length}
        </h1>
        <p className="text-slate-600">{formatAbacusResultMeta(category, levelName)}</p>
        {levelLabel ? (
          <p className="mt-1 text-base font-semibold text-[#0b1f3a]">Level: {levelLabel}</p>
        ) : (
          <p className="mt-1 text-sm text-amber-700">Level: not recorded for this session</p>
        )}
        {saved ? <p className="mt-1 text-xs text-green-700">Result saved to My Results</p> : null}
        {saveError ? <p className="mt-1 text-xs text-red-600">{saveError}</p> : null}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {problems.map((p, i) => {
          if (!p) return null;
          const ok = Number(userAnswers[i]) === answers[i];
          return (
            <div key={i} className="rounded-xl border bg-white p-4 text-left shadow-sm">
              <p className="text-xs font-bold text-slate-500">Question {i + 1}</p>
              <pre className="mt-2 whitespace-pre-wrap text-sm text-slate-800">{formatAbacusQuestion(p)}</pre>
              <p className="mt-2 rounded bg-amber-50 px-2 py-1 text-sm">Your: {userAnswers[i] ?? '—'}</p>
              <p className="mt-1 rounded bg-green-50 px-2 py-1 text-sm">Ans: {answers[i]}</p>
              <p className={`mt-1 text-sm font-bold ${ok ? 'text-green-700' : 'text-red-600'}`}>{ok ? '✔' : '✘'}</p>
            </div>
          );
        })}
      </div>

      {!problems.length ? (
        <p className="mt-8 text-center text-slate-500">No result data found. Complete a practice session first.</p>
      ) : null}

      <div className="mt-8 mb-4 flex flex-wrap justify-center gap-3 pb-2 sm:pb-0">
        <Button asChild className="bg-emerald-600 hover:bg-emerald-700">
          <Link href={ABACUS_ROUTES.practice} onClick={clearResultStorage}>Practice again</Link>
        </Button>
        <Button variant="outline" asChild>
          <Link href={abacusPortalHomePath(getUser()?.role)} onClick={clearResultStorage}>Home</Link>
        </Button>
      </div>
    </AbacusModuleLayout>
  );
}
