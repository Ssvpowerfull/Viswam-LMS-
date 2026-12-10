import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { useToast } from '@/hooks/use-toast';
import {
  fetchExamDraft,
  saveExamDraft,
  submitExamResult,
  type Exam,
  type SubmitExamResponse,
} from '@/lib/exam-api';
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flag,
  Loader2,
  Send,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type Props = {
  exam: Exam;
  onSubmitted: (result: SubmitExamResponse) => void;
};

function formatTime(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function ExamTakeFlow({ exam, onSubmitted }: Props) {
  const { toast } = useToast();
  const questions = exam.questions || [];
  const total = questions.length;
  const durationSec = Math.max(60, (exam.duration || 60) * 60);

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [flagged, setFlagged] = useState<Set<string>>(new Set());
  const [remaining, setRemaining] = useState(durationSec);
  const [submitting, setSubmitting] = useState(false);
  const [confirmSubmit, setConfirmSubmit] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [clockReady, setClockReady] = useState(false);
  const startedAt = useRef(Date.now());
  const questionStartedAt = useRef(Date.now());
  const timings = useRef<Record<string, number>>({});

  const current = questions[index];

  const answeredCount = useMemo(
    () =>
      questions.filter((q) => {
        const a = answers[String(q._id)];
        return a !== undefined && a !== '' && !(Array.isArray(a) && a.length === 0);
      }).length,
    [questions, answers],
  );

  const recordTiming = useCallback((qId: string) => {
    const elapsed = Math.floor((Date.now() - questionStartedAt.current) / 1000);
    timings.current[qId] = (timings.current[qId] || 0) + elapsed;
    questionStartedAt.current = Date.now();
  }, []);

  const goTo = useCallback(
    (next: number) => {
      if (current) recordTiming(String(current._id));
      setIndex(Math.max(0, Math.min(next, total - 1)));
    },
    [current, recordTiming, total],
  );

  const doSubmit = useCallback(async () => {
    if (submitting) return;
    if (current) recordTiming(String(current._id));
    setSubmitting(true);
    try {
      const timeTaken = Math.floor((Date.now() - startedAt.current) / 1000);
      const result = await submitExamResult({
        examId: exam._id,
        examTitle: exam.title,
        timeTaken,
        answers,
        questionTimings: timings.current,
      });
      onSubmitted(result);
    } catch (e) {
      toast({ title: 'Submit failed', description: String(e), variant: 'destructive' });
    } finally {
      setSubmitting(false);
      setConfirmSubmit(false);
    }
  }, [answers, current, exam._id, exam.title, onSubmitted, recordTiming, submitting, toast]);

  useEffect(() => {
    const el = document.documentElement;
    el.requestFullscreen?.().catch(() => {});
    return () => {
      if (document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const draft = await fetchExamDraft(exam._id);
        if (cancelled || !draft) return;
        if (draft.answers) setAnswers(draft.answers);
        if (draft.startedAt) {
          startedAt.current = new Date(draft.startedAt).getTime();
          setRemaining(Math.max(0, Number(draft.remainingSeconds) || 0));
        }
      } catch {
        // A missing saved copy starts a fresh countdown.
      } finally {
        if (!cancelled) setClockReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [exam._id]);

  useEffect(() => {
    if (!clockReady) return;
    const timer = window.setTimeout(() => {
      void saveExamDraft({
        examId: exam._id,
        answers,
        questionTimings: timings.current,
      }).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [answers, clockReady, exam._id]);

  useEffect(() => {
    if (!clockReady) return;
    if (remaining <= 0) {
      void doSubmit();
      return;
    }
    const t = window.setInterval(() => setRemaining((r) => r - 1), 1000);
    return () => clearInterval(t);
  }, [remaining, doSubmit, clockReady]);

  const setMcqAnswer = (qId: string, value: string) => {
    setAnswers((a) => ({ ...a, [qId]: value }));
  };

  const toggleMulti = (qId: string, value: string) => {
    setAnswers((a) => {
      const prev = Array.isArray(a[qId]) ? (a[qId] as string[]) : [];
      const set = new Set(prev);
      if (set.has(value)) set.delete(value);
      else set.add(value);
      return { ...a, [qId]: [...set] };
    });
  };

  if (!current) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <p className="text-slate-500">This exam has no questions.</p>
      </div>
    );
  }

  const qId = String(current._id);
  const qType = current.questionType;
  const options = current.options || [];
  const isFlagged = flagged.has(qId);
  const timerPct = (remaining / durationSec) * 100;

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-50">
      {/* Top bar */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b bg-white px-3 py-2 sm:px-4 sm:py-3">
        <div className="min-w-0">
          <h1 className="truncate text-sm font-bold text-slate-900 sm:text-base">{exam.title}</h1>
          <p className="text-xs text-slate-500">
            Q {index + 1} / {total} · {answeredCount} answered
          </p>
        </div>
        <div
          className={cn(
            'flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-mono text-sm font-bold',
            remaining < 300 ? 'bg-red-100 text-red-700' : 'bg-slate-100 text-slate-800',
          )}
        >
          <Clock className="h-4 w-4" />
          {formatTime(remaining)}
        </div>
          <Button type="button" size="sm" variant="outline" onClick={() => setReviewing(true)} disabled={submitting}>
            Review
          </Button>
          <Button
          type="button"
          size="sm"
          className="shrink-0 bg-emerald-600 hover:bg-emerald-700"
          onClick={() => setConfirmSubmit(true)}
          disabled={submitting}
        >
          {submitting ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <Send className="mr-1 h-4 w-4" />}
          Submit
        </Button>
      </header>

      <Progress value={timerPct} className="h-1 shrink-0 rounded-none" />

      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        {/* Question panel */}
        <main className="flex min-h-0 flex-1 flex-col overflow-y-auto p-3 sm:p-5">
          <Card className="mb-4 border-0 shadow-md">
            <CardContent className="space-y-4 p-4 sm:p-6">
              <div className="flex flex-wrap items-center gap-2">
                <Badge>{qType.toUpperCase()}</Badge>
                {current.subject ? <Badge variant="secondary">{current.subject}</Badge> : null}
                <Badge variant="outline">{current.marks} marks</Badge>
                <Button
                  type="button"
                  size="sm"
                  variant={isFlagged ? 'default' : 'outline'}
                  className="ml-auto"
                  onClick={() => {
                    setFlagged((f) => {
                      const next = new Set(f);
                      if (next.has(qId)) next.delete(qId);
                      else next.add(qId);
                      return next;
                    });
                  }}
                >
                  <Flag className="mr-1 h-3.5 w-3.5" />
                  {isFlagged ? 'Flagged' : 'Flag'}
                </Button>
              </div>

              {exam.paperUrl ? (
                <a href={exam.paperUrl} target="_blank" rel="noreferrer" className="text-sm font-medium text-indigo-700 underline">
                  Open the question paper
                </a>
              ) : null}

              <div>
                <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Question</p>
                <p className="whitespace-pre-line text-base leading-relaxed text-slate-900 sm:text-lg">{current.questionText}</p>
              </div>

              {(current.questionImages?.length ? current.questionImages : current.questionImage ? [current.questionImage] : []).length > 0 ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                    {(current.questionImages?.length || 0) > 1 ? 'Diagrams' : 'Diagram'}
                  </p>
                  {(current.questionImages?.length ? current.questionImages : [current.questionImage as string]).map((src) => (
                    <img key={src} src={src} alt="Question" className="max-h-72 rounded-lg object-contain" />
                  ))}
                </div>
              ) : null}

              {qType === 'integer' ? (
                <Input
                  type="number"
                  placeholder="Enter your answer"
                  value={String(answers[qId] ?? '')}
                  onChange={(e) => setMcqAnswer(qId, e.target.value)}
                  className="max-w-xs text-lg"
                />
              ) : qType === 'fill_blank' ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Fill in the blank</p>
                  <Input
                    placeholder="Type the missing word or number"
                    value={String(answers[qId] ?? '')}
                    onChange={(e) => setMcqAnswer(qId, e.target.value)}
                    className="max-w-md text-lg"
                  />
                </div>
              ) : qType === 'descriptive' ? (
                <textarea
                  rows={6}
                  placeholder="Write your answer"
                  value={String(answers[qId] ?? '')}
                  onChange={(e) => setMcqAnswer(qId, e.target.value)}
                  className="w-full rounded-xl border border-slate-200 p-3 text-base"
                />
              ) : qType === 'multiple' ? (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Options · select every correct answer</p>
                  {options.map((opt, i) => {
                    const text = opt.text || '';
                    const checked = Array.isArray(answers[qId]) && (answers[qId] as string[]).includes(text);
                    return (
                      <label
                        key={i}
                        className={cn(
                          'flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors',
                          checked ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 hover:bg-slate-50',
                        )}
                      >
                        <Checkbox checked={checked} onCheckedChange={() => toggleMulti(qId, text)} />
                        <span className="min-w-0 flex-1">
                          {text ? <span className="block text-sm sm:text-base">{text}</span> : null}
                          {opt.image ? <img src={opt.image} alt="" className="mt-2 max-h-40 rounded-md object-contain" /> : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Options · choose one</p>
                  {options.map((opt, i) => {
                    const text = opt.text || '';
                    const letter = String.fromCharCode(65 + i);
                    const selected = answers[qId] === text;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => setMcqAnswer(qId, text)}
                        className={cn(
                          'flex w-full items-start gap-3 rounded-xl border p-3 text-left transition-colors',
                          selected ? 'border-emerald-400 bg-emerald-50' : 'border-slate-200 hover:bg-slate-50',
                        )}
                      >
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-sm font-bold">
                          {letter}
                        </span>
                        <span className="min-w-0 flex-1">
                          {text ? <span className="block text-sm sm:text-base">{text}</span> : null}
                          {opt.image ? <img src={opt.image} alt="" className="mt-2 max-h-40 rounded-md object-contain" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>

          <div className="mt-auto flex items-center justify-between gap-2 pb-4">
            <Button type="button" variant="outline" disabled={index === 0} onClick={() => goTo(index - 1)}>
              <ChevronLeft className="mr-1 h-4 w-4" />
              Previous
            </Button>
            {index < total - 1 ? (
              <Button type="button" onClick={() => goTo(index + 1)}>
                Next
                <ChevronRight className="ml-1 h-4 w-4" />
              </Button>
            ) : (
              <Button type="button" onClick={() => setConfirmSubmit(true)} disabled={submitting}>
                {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Send className="mr-2 h-4 w-4" />}
                Submit exam
              </Button>
            )}
          </div>
        </main>

        {/* Question palette — desktop sidebar, mobile bottom sheet style */}
        <aside className="shrink-0 border-t bg-white p-3 md:w-56 md:border-l md:border-t-0">
          <p className="mb-2 hidden text-xs font-semibold uppercase tracking-wide text-slate-500 md:block">
            Questions
          </p>
          <div className="flex flex-wrap gap-1.5 md:grid md:grid-cols-4">
            {questions.map((q, i) => {
              const id = String(q._id);
              const ans = answers[id];
              const done = ans !== undefined && ans !== '' && !(Array.isArray(ans) && ans.length === 0);
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => goTo(i)}
                  className={cn(
                    'relative flex h-9 w-9 items-center justify-center rounded-lg text-xs font-semibold transition-colors',
                    index === i && 'ring-2 ring-emerald-500',
                    done ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600',
                    flagged.has(id) && 'ring-1 ring-amber-400',
                  )}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
          <Button
            type="button"
            className="mt-3 w-full"
            variant="destructive"
            size="sm"
            onClick={() => setConfirmSubmit(true)}
            disabled={submitting}
          >
            Submit exam
          </Button>
        </aside>
      </div>

      {reviewing && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <Card className="max-h-[85vh] w-full max-w-lg overflow-y-auto">
            <CardContent className="space-y-3 p-5">
              <h3 className="font-bold">Review your answers</h3>
              <p className="text-sm text-slate-600">
                {answeredCount} of {total} answered. You can still change an answer before time runs out.
              </p>
              {questions.map((q, i) => {
                const id = String(q._id);
                const ans = answers[id];
                const text = Array.isArray(ans) ? ans.join(', ') : String(ans ?? '');
                return (
                  <button
                    key={id}
                    type="button"
                    className="block w-full rounded-xl border p-3 text-left"
                    onClick={() => {
                      goTo(i);
                      setReviewing(false);
                    }}
                  >
                    <div className="text-xs font-semibold text-slate-500">Question {i + 1}</div>
                    <div className="text-sm text-slate-800">{text.trim() ? text : 'Not answered'}</div>
                  </button>
                );
              })}
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1" onClick={() => setReviewing(false)}>
                  Back to paper
                </Button>
                <Button type="button" className="flex-1" onClick={() => { setReviewing(false); setConfirmSubmit(true); }}>
                  Submit
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {confirmSubmit && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/50 p-4">
          <Card className="w-full max-w-sm">
            <CardContent className="space-y-4 p-5">
              <div className="flex items-center gap-2 text-amber-700">
                <AlertTriangle className="h-5 w-5" />
                <h3 className="font-bold">Submit exam?</h3>
              </div>
              <p className="text-sm text-slate-600">
                You answered {answeredCount} of {total} questions. Unanswered questions will be marked as not
                attempted.
              </p>
              <div className="flex gap-2">
                <Button type="button" variant="outline" className="flex-1" onClick={() => setConfirmSubmit(false)}>
                  Continue
                </Button>
                <Button type="button" className="flex-1" disabled={submitting} onClick={() => void doSubmit()}>
                  {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Submit'}
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
