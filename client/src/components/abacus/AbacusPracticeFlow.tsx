import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Link, useLocation } from 'wouter';
import { AbacusPortalCatalogDropdowns } from '@/components/abacus/AbacusPortalCatalogDropdowns';
import { AbacusPhysicalPracticeSheet } from '@/components/abacus/AbacusPhysicalPracticeSheet';
import { AbacusQuestionPanel } from '@/components/abacus/AbacusQuestionPanel';
import { AbacusSessionResultView } from '@/components/abacus/AbacusSessionResultView';
import { LegacySorobanPanel } from '@/components/abacus/LegacySorobanPanel';
import { Button } from '@/components/ui/button';
import { formatAbacusAccessDisplay, formatAbacusCeilingLabel } from '@/lib/abacus-access';
import {
  fetchAbacusPortalCatalog,
  generateAbacusQuestionSet,
  saveAbacusPracticeResult,
  type AbacusPortalCatalogCategory,
  type AbacusPortalProfile,
  type AbacusQuestionSet,
} from '@/lib/abacus-api';
import {
  assessmentTimeLimitSec,
  defaultQuestionCount,
  practiceIntroSubtitle,
  practiceIntroTitle,
  allowsDecimalAnswers,
  requiresManualAnswerEntry,
  sanitizeDecimalAnswerInput,
  scoreAbacusAnswer,
  type PracticeMode,
} from '@/lib/abacus-practice-utils';
import { noteModuleUsageActivity, noteModuleUsagePlayback } from '@/hooks/use-module-usage-tracker';

/** Mount practice canvases on document.body so exe shells can't trap them in a centered column. */
function AbacusFullscreenPortal({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  if (typeof document === 'undefined') return null;
  return createPortal(
    <div className="abacus-physical-canvas" role="dialog" aria-modal="true" aria-label={label}>
      {children}
    </div>,
    document.body,
  );
}

type Props = {
  mode: PracticeMode;
  profile: AbacusPortalProfile;
  /** Leave physical/practice fullscreen (Back). */
  exitHref?: string;
};

type Phase = 'intro' | 'active' | 'done';

export function AbacusPracticeFlow({ mode, profile, exitHref }: Props) {
  const [, setLocation] = useLocation();
  const [phase, setPhase] = useState<Phase>('intro');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const [questionSet, setQuestionSet] = useState<AbacusQuestionSet | null>(null);
  const [index, setIndex] = useState(0);
  const [score, setScore] = useState(0);
  const [abacusAnswer, setAbacusAnswer] = useState(0);
  const [sorobanResetKey, setSorobanResetKey] = useState(0);
  const [startedAt, setStartedAt] = useState(0);
  const [elapsed, setElapsed] = useState(0);
  const [catalog, setCatalog] = useState<AbacusPortalCatalogCategory[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(false);
  const [category, setCategory] = useState(profile.user.category);
  const [level, setLevel] = useState(profile.user.level);
  const [userAnswers, setUserAnswers] = useState<number[]>([]);
  const [physicalAnswers, setPhysicalAnswers] = useState<string[]>([]);
  const [manualAnswer, setManualAnswer] = useState('');
  const [timeTakenSec, setTimeTakenSec] = useState(0);
  const [saveError, setSaveError] = useState('');

  const showSoroban = mode === 'practice' || mode === 'assessment';
  const usesCatalogIntro =
    mode === 'practice' || mode === 'assessment' || mode === 'physical-practice';
  const physicalFullscreen = mode === 'physical-practice';
  const sessionFullscreen = physicalFullscreen || phase === 'active' || phase === 'done';

  // Keep module-usage heartbeats alive during hands-off / fullscreen practice
  // so digital & physical time is credited (idle policy would otherwise cut it).
  useEffect(() => {
    if (phase !== 'active') {
      noteModuleUsagePlayback(false);
      return;
    }
    noteModuleUsagePlayback(true);
    noteModuleUsageActivity();
    const id = window.setInterval(() => noteModuleUsageActivity(), 20_000);
    return () => {
      window.clearInterval(id);
      noteModuleUsagePlayback(false);
    };
  }, [phase]);

  useEffect(() => {
    if (!sessionFullscreen) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, [sessionFullscreen]);

  const exitFullscreenSession = () => {
    if (exitHref) {
      setLocation(exitHref);
      return;
    }
    setPhase('intro');
    setQuestionSet(null);
    setIndex(0);
    setScore(0);
    setMsg('');
    setUserAnswers([]);
    setPhysicalAnswers([]);
    setManualAnswer('');
    setSaveError('');
  };

  const ceilingLabel = useMemo(
    () => formatAbacusCeilingLabel(profile.user.category, profile.user.level),
    [profile.user.category, profile.user.level],
  );
  const unlockedLabel = useMemo(
    () =>
      formatAbacusAccessDisplay(
        profile.user.accessSummary,
        profile.user.category,
        profile.user.level,
      ),
    [profile.user.accessSummary, profile.user.category, profile.user.level],
  );

  const limit = assessmentTimeLimitSec(mode);
  const questions = questionSet?.questions || [];
  const current = questions[index];
  const total = questions.length;
  const manualAnswerEntry = useMemo(
    () => requiresManualAnswerEntry(questionSet?.category ?? category, questionSet?.levelName ?? level),
    [questionSet?.category, questionSet?.levelName, category, level],
  );
  const decimalAnswersAllowed = useMemo(
    () => allowsDecimalAnswers(questionSet?.category ?? category, questionSet?.levelName ?? level),
    [questionSet?.category, questionSet?.levelName, category, level],
  );

  useEffect(() => {
    if (!usesCatalogIntro || phase !== 'intro') return;
    let cancelled = false;
    setCatalogLoading(true);
    void fetchAbacusPortalCatalog()
      .then((data) => {
        if (cancelled) return;
        const cats = data.categories || [];
        setCatalog(cats);
        const cat = cats.find((c) => c.category === profile.user.category) || cats[0];
        if (cat) {
          setCategory(cat.category);
          const lvl =
            cat.levels.find((l) => l.level_name === profile.user.level) || cat.levels[0];
          if (lvl) setLevel(lvl.level_name);
        }
      })
      .catch(() => {
        if (!cancelled) setMsg('Could not load catalog');
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [usesCatalogIntro, phase, profile.user.category, profile.user.level]);

  const finishSession = async (
    set: AbacusQuestionSet | null,
    finalScore: number,
    startMs: number,
    answersSnapshot?: number[],
  ) => {
    if (!set) return;
    setBusy(true);
    setSaveError('');
    const elapsedSec = Math.floor((Date.now() - startMs) / 1000);
    try {
      await saveAbacusPracticeResult({
        mode,
        category: set.category,
        level_name: set.levelName,
        level_rank: set.levelRank,
        score: finalScore,
        total: set.questions.length,
        time_taken: elapsedSec,
        question_set_id: set.id,
      });
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save result');
    }
    if (answersSnapshot) setUserAnswers(answersSnapshot);
    setScore(finalScore);
    setTimeTakenSec(elapsedSec);
    setPhase('done');
    setBusy(false);
  };

  useEffect(() => {
    if (phase !== 'active' || !limit) return;
    const timer = window.setInterval(() => {
      const sec = Math.floor((Date.now() - startedAt) / 1000);
      setElapsed(sec);
      if (sec >= limit) {
        void finishSession(questionSet, score, startedAt, userAnswers);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase, limit, startedAt, score, questionSet, userAnswers]);

  const resetSession = () => {
    setPhase('intro');
    setQuestionSet(null);
    setIndex(0);
    setScore(0);
    setUserAnswers([]);
    setPhysicalAnswers([]);
    setManualAnswer('');
    setAbacusAnswer(0);
    setSaveError('');
    setTimeTakenSec(0);
    setMsg('');
  };

  const exitActiveSession = () => {
    if (mode === 'assessment') {
      void finishSession(questionSet, score, startedAt, userAnswers);
      return;
    }
    resetSession();
  };

  const startSession = async () => {
    setBusy(true);
    setMsg('');
    try {
      const catRow = catalog.find((c) => c.category === category);
      const levelRow = catRow?.levels.find((l) => l.level_name === level);
      if (!catRow || !levelRow) {
        setMsg('Select a valid category and level before starting.');
        return;
      }

      const set = await generateAbacusQuestionSet({
        category: catRow.category,
        level: levelRow.level_name,
        mode,
        count: defaultQuestionCount(mode),
      });
      setQuestionSet(set);
      setIndex(0);
      setScore(0);
      setAbacusAnswer(0);
      setUserAnswers([]);
      setPhysicalAnswers(Array(set.questions.length).fill(''));
      setManualAnswer('');
      setSaveError('');
      setTimeTakenSec(0);
      setSorobanResetKey((k) => k + 1);
      setStartedAt(Date.now());
      setElapsed(0);
      setPhase('active');
    } catch (err) {
      setMsg(err instanceof Error ? err.message : 'Could not start session');
    } finally {
      setBusy(false);
    }
  };

  const submitPhysicalAnswers = () => {
    if (!questionSet) return;
    const parsed: number[] = questions.map((q, i) => {
      const raw = physicalAnswers[i]?.trim() ?? '';
      return raw === '' ? Number.NaN : Number(raw);
    });
    if (parsed.every((v) => Number.isNaN(v))) {
      setMsg('Please answer at least one question');
      return;
    }
    setMsg('');
    let finalScore = 0;
    questions.forEach((q, i) => {
      const val = parsed[i];
      if (!Number.isNaN(val) && scoreAbacusAnswer(val, Number(q.total))) {
        finalScore += 1;
      }
    });
    void finishSession(questionSet, finalScore, startedAt, parsed);
  };

  const submitAnswer = () => {
    if (!current || !questionSet) return;
    const parsed = manualAnswerEntry
      ? Number(manualAnswer.trim())
      : showSoroban
        ? abacusAnswer
        : Number.NaN;
    const nextAnswers = [...userAnswers, parsed];
    const correct = scoreAbacusAnswer(parsed, Number(current.total));
    const nextScore = score + (correct ? 1 : 0);
    setManualAnswer('');
    setAbacusAnswer(0);

    if (index + 1 >= total) {
      void finishSession(questionSet, nextScore, startedAt, nextAnswers);
      return;
    }
    setUserAnswers(nextAnswers);
    setScore(nextScore);
    setIndex((i) => i + 1);
    setSorobanResetKey((k) => k + 1);
  };

  const canSubmit = manualAnswerEntry ? Boolean(manualAnswer.trim()) : showSoroban ? true : false;

  const timerLabel = useMemo(() => {
    if (!limit) return null;
    const left = Math.max(limit - elapsed, 0);
    const m = Math.floor(left / 60);
    const s = left % 60;
    return `${m}:${String(s).padStart(2, '0')}`;
  }, [limit, elapsed]);

  const handleAbacusValue = useCallback((value: number) => {
    setAbacusAnswer(value);
  }, []);

  if (phase === 'intro' && usesCatalogIntro) {
    const startLabel =
      busy ? 'Starting…' : mode === 'assessment' ? 'Start Assignment' : 'Start Practice';
    const questionCount = defaultQuestionCount(mode);
    const timeLimit = assessmentTimeLimitSec(mode);

    const introBody = (
      <>
        <div>
          <h1 className="text-2xl font-bold text-[#0b1f3a]">{practiceIntroTitle(mode)}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {profile.school?.name || practiceIntroSubtitle(mode, category, level)}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-6">
          <div className="mb-3 space-y-1">
            <p className="text-xs text-slate-500">Assigned up to {ceilingLabel}</p>
            {unlockedLabel && unlockedLabel !== ceilingLabel ? (
              <p className="text-xs text-slate-500">Unlocked: {unlockedLabel}</p>
            ) : null}
          </div>
          <AbacusPortalCatalogDropdowns
            catalog={catalog}
            category={category}
            level={level}
            onCategoryChange={setCategory}
            onLevelChange={setLevel}
            loading={catalogLoading}
          />

          <div className="mt-4 flex flex-wrap gap-2">
            <span className="abacus-meta-chip inline-flex items-center rounded-full px-3 py-1.5 text-xs font-bold tracking-wide">
              {questionCount} questions
            </span>
            {timeLimit ? (
              <span className="abacus-meta-chip abacus-meta-chip--timer inline-flex items-center rounded-full px-3 py-1.5 text-xs font-bold tracking-wide">
                {Math.floor(timeLimit / 60)}:{String(timeLimit % 60).padStart(2, '0')} timer
              </span>
            ) : null}
          </div>

          <p className="mt-3 text-sm text-slate-600">
            {mode === 'physical-practice'
              ? manualAnswerEntry
                ? decimalAnswersAllowed
                  ? `All ${questionCount} questions on one sheet. Use your abacus kit, then type each answer (decimals allowed).`
                  : `All ${questionCount} questions on one sheet. Use your abacus kit, then type each answer.`
                : `All ${questionCount} questions appear on one sheet. Use your real abacus, then enter each answer.`
              : mode === 'practice'
                ? manualAnswerEntry
                  ? decimalAnswersAllowed
                    ? 'Use your abacus kit and type each answer below the question (decimals allowed).'
                    : 'Type your answer for each question (Seniors Level 4+).'
                  : 'Interactive soroban on the left; answer each question on the right.'
                : manualAnswerEntry
                  ? decimalAnswersAllowed
                    ? 'Timed assignment. Use your abacus kit and type each answer (decimals allowed).'
                    : 'Timed assignment. Type your answer for each question.'
                  : 'Complete all questions before time runs out.'}
          </p>

          <Button
            type="button"
            className="mt-4 w-full rounded-full bg-emerald-600 hover:bg-emerald-700 sm:w-auto"
            onClick={() => void startSession()}
            disabled={busy || !category || !level || catalogLoading}
          >
            {startLabel}
          </Button>
        </div>

        {msg ? <p className="text-sm text-red-600">{msg}</p> : null}
      </>
    );

    if (physicalFullscreen) {
      return (
        <AbacusFullscreenPortal label={practiceIntroTitle(mode)}>
          <div className="abacus-physical-canvas__bar">
            <Button type="button" variant="ghost" size="sm" onClick={exitFullscreenSession}>
              ← Back to Practice
            </Button>
          </div>
          <div className="abacus-physical-canvas__body abacus-physical-canvas__body--pad-lg">
            <div className="w-full max-w-none space-y-4">{introBody}</div>
          </div>
        </AbacusFullscreenPortal>
      );
    }

    return <div className="space-y-4">{introBody}</div>;
  }

  if (phase === 'done' && questionSet) {
    const resultView = (
      <AbacusSessionResultView
        mode={mode}
        score={score}
        total={total}
        category={questionSet.category}
        levelName={questionSet.levelName}
        timeTakenSec={timeTakenSec}
        questions={questions}
        userAnswers={userAnswers}
        saveError={saveError}
        schoolName={profile.school?.name}
        onRetry={resetSession}
      />
    );

    return (
      <AbacusFullscreenPortal label="Practice results">
        <div className="abacus-physical-canvas__bar">
          <Button type="button" variant="ghost" size="sm" onClick={exitFullscreenSession}>
            ← Back to Practice
          </Button>
        </div>
        <div className="abacus-physical-canvas__body abacus-physical-canvas__body--pad-lg">
          <div className="w-full max-w-none">{resultView}</div>
        </div>
      </AbacusFullscreenPortal>
    );
  }

  if (phase === 'active' && mode === 'physical-practice' && questionSet) {
    return (
      <AbacusFullscreenPortal label="Physical practice">
        <div className="abacus-physical-canvas__bar">
          <Button type="button" variant="ghost" size="sm" onClick={resetSession}>
            ← Back
          </Button>
          <p className="text-sm font-medium" style={{ color: 'var(--m-text-muted, #475569)' }}>
            {questionSet.category} · {questionSet.levelName}
          </p>
        </div>
        {msg ? (
          <p className="shrink-0 px-4 pt-2 text-sm text-red-600 sm:px-6">{msg}</p>
        ) : null}
        <div className="abacus-physical-canvas__body">
          <AbacusPhysicalPracticeSheet
            questions={questions}
            answers={physicalAnswers}
            allowDecimalAnswers={decimalAnswersAllowed}
            onChangeAnswer={(i, value) => {
              setPhysicalAnswers((prev) => {
                const next = [...prev];
                next[i] = decimalAnswersAllowed
                  ? sanitizeDecimalAnswerInput(value)
                  : value.replace(/[^\d]/g, '');
                return next;
              });
            }}
            onSubmit={submitPhysicalAnswers}
            onClear={() => {
              setPhysicalAnswers(Array(questions.length).fill(''));
              setMsg('');
            }}
            busy={busy}
          />
        </div>
      </AbacusFullscreenPortal>
    );
  }

  if (phase === 'active' && showSoroban && current && questionSet) {
    return (
      <div className="abacus-practice-canvas fixed inset-0 z-[100] flex flex-col bg-[#e8f4f0] lg:flex-row">
        <div className="abacus-practice-soroban-col flex min-h-0 flex-[3] flex-col p-2 lg:p-3">
          <LegacySorobanPanel
            resetKey={sorobanResetKey}
            onValueChange={handleAbacusValue}
            showBack={mode === 'practice'}
            onBack={resetSession}
          />
        </div>
        <div className="abacus-practice-question-pane flex min-h-0 flex-[2] flex-col border-t border-slate-200 bg-[#f0f7f4] p-3 lg:border-l lg:border-t-0">
          {msg ? <p className="mb-2 text-sm text-red-600">{msg}</p> : null}
          <AbacusQuestionPanel
            variant="landscape"
            question={current}
            questionIndex={index}
            answer={abacusAnswer}
            manualEntry={manualAnswerEntry}
            allowDecimals={decimalAnswersAllowed}
            manualAnswer={manualAnswer}
            onManualAnswerChange={setManualAnswer}
            onNext={submitAnswer}
            isLast={index + 1 >= total}
            busy={busy}
            timerLabel={timerLabel}
            canSubmit={canSubmit}
          />
          <button
            type="button"
            className="mt-2 text-center text-sm font-semibold text-amber-700 hover:underline"
            onClick={() => void finishSession(questionSet, score, startedAt, userAnswers)}
          >
            End early
          </button>
          {mode === 'assessment' ? (
            <button
              type="button"
              className="mt-1 text-center text-xs text-slate-500 hover:underline"
              onClick={exitActiveSession}
            >
              Submit current progress
            </button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div className="p-6 text-center text-sm text-slate-500">
      Loading questions…
      <Button type="button" variant="link" asChild className="mt-2 block">
        <Link href="/abacus/student">Back to dashboard</Link>
      </Button>
    </div>
  );
}
