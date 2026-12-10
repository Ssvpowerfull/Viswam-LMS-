import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type { ExamQuestion, ExamResult } from '@/lib/exam-api';
import { normalizeQuestionOptions } from '@/lib/exam-question-display';
import {
  buildQuestionReviewList,
  formatCorrectAnswer,
  formatReviewDuration,
  formatUserAnswer,
  isAnswerSelected,
  labelReviewSubject,
  type QuestionReviewStatus,
} from '@/lib/exam-review-utils';
import {
  ArrowLeft,
  BookOpen,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Circle,
  Clock,
  Lightbulb,
  MinusCircle,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { cn } from '@/lib/utils';

type Props = {
  result: ExamResult;
  questions: ExamQuestion[];
  examTitle?: string;
  onBack: () => void;
};

type Filter = 'all' | QuestionReviewStatus;

const FILTER_OPTIONS: { key: Filter; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'correct', label: 'Correct' },
  { key: 'wrong', label: 'Wrong' },
  { key: 'not_answered', label: 'Skipped' },
];

function statusConfig(status: QuestionReviewStatus) {
  if (status === 'correct') {
    return {
      label: 'Correct',
      icon: CheckCircle2,
      banner: 'from-emerald-500 to-teal-600',
      badge: 'bg-emerald-100 text-emerald-800 border-emerald-200',
      dot: 'bg-emerald-500',
      ring: 'ring-emerald-400',
    };
  }
  if (status === 'wrong') {
    return {
      label: 'Incorrect',
      icon: XCircle,
      banner: 'from-rose-500 to-red-600',
      badge: 'bg-red-100 text-red-800 border-red-200',
      dot: 'bg-red-500',
      ring: 'ring-red-400',
    };
  }
  return {
    label: 'Not answered',
    icon: MinusCircle,
    banner: 'from-slate-500 to-slate-600',
    badge: 'bg-slate-100 text-slate-700 border-slate-200',
    dot: 'bg-slate-400',
    ring: 'ring-slate-300',
  };
}

export function ExamReviewView({ result, questions, examTitle, onBack }: Props) {
  const [filter, setFilter] = useState<Filter>('all');
  const [visiblePos, setVisiblePos] = useState(0);

  const reviewList = useMemo(() => buildQuestionReviewList(result, questions), [result, questions]);

  const counts = useMemo(
    () => ({
      correct: reviewList.filter((r) => r.meta.status === 'correct').length,
      wrong: reviewList.filter((r) => r.meta.status === 'wrong').length,
      skipped: reviewList.filter((r) => r.meta.status === 'not_answered').length,
    }),
    [reviewList],
  );

  const visibleIndices = useMemo(() => {
    if (filter === 'all') return reviewList.map((r) => r.index);
    return reviewList.filter((r) => r.meta.status === filter).map((r) => r.index);
  }, [filter, reviewList]);

  useEffect(() => {
    setVisiblePos(0);
  }, [filter]);

  if (!questions.length) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 p-6">
        <div className="text-center">
          <BookOpen className="mx-auto mb-3 h-10 w-10 text-slate-300" />
          <p className="text-slate-500">No questions to review.</p>
          <Button type="button" className="mt-4" onClick={onBack}>
            Back
          </Button>
        </div>
      </div>
    );
  }

  const currentIndex = visibleIndices[visiblePos] ?? 0;
  const current = questions[currentIndex];
  const meta = reviewList[currentIndex]?.meta;
  const status = meta?.status || 'not_answered';
  const cfg = statusConfig(status);
  const StatusIcon = cfg.icon;

  const answers = (result.answers || {}) as Record<string, unknown>;
  const qId = String(current._id);
  const userAns = answers[qId];
  const displayOptions = normalizeQuestionOptions(current.options, current.correctAnswer);
  const progressPct = Math.round(((visiblePos + 1) / Math.max(visibleIndices.length, 1)) * 100);
  const title = examTitle || result.examTitle;

  const goPrev = () => setVisiblePos((p) => Math.max(0, p - 1));
  const goNext = () => setVisiblePos((p) => Math.min(visibleIndices.length - 1, p + 1));

  return (
    <div className="min-h-screen bg-gradient-to-b from-indigo-50/60 via-slate-50 to-white pb-28">
      <div className="mx-auto max-w-2xl px-4 pt-4 sm:px-6 sm:pt-6">
        <div className="mb-4 flex items-center gap-3">
          <Button type="button" variant="ghost" size="icon" onClick={onBack}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Answer review</p>
            <h1 className="truncate text-lg font-bold text-slate-900">{title}</h1>
          </div>
        </div>

        <div className="mb-4 grid grid-cols-3 gap-2">
          <SummaryPill label="Correct" value={counts.correct} tone="emerald" />
          <SummaryPill label="Wrong" value={counts.wrong} tone="red" />
          <SummaryPill label="Skipped" value={counts.skipped} tone="slate" />
        </div>

        <div className="mb-3 flex flex-wrap gap-2">
          {FILTER_OPTIONS.map(({ key, label }) => {
            const count =
              key === 'all'
                ? questions.length
                : key === 'correct'
                  ? counts.correct
                  : key === 'wrong'
                    ? counts.wrong
                    : counts.skipped;
            return (
              <button
                key={key}
                type="button"
                onClick={() => setFilter(key)}
                className={cn(
                  'rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors',
                  filter === key
                    ? 'border-indigo-600 bg-indigo-600 text-white shadow-sm'
                    : 'border-slate-200 bg-white text-slate-600 hover:border-indigo-200 hover:text-indigo-700',
                )}
              >
                {label} ({count})
              </button>
            );
          })}
        </div>

        <ScrollQuestionGrid
          questions={questions}
          reviewList={reviewList}
          visibleIndices={visibleIndices}
          currentIndex={currentIndex}
          onSelect={(idx) => {
            const pos = visibleIndices.indexOf(idx);
            if (pos >= 0) setVisiblePos(pos);
          }}
        />

        {visibleIndices.length === 0 ? (
          <Card className="mt-4 border-dashed">
            <CardContent className="py-12 text-center text-sm text-slate-500">
              No questions in this filter.
            </CardContent>
          </Card>
        ) : (
          <>
            <div className="mb-3 mt-4">
              <div className="mb-1 flex justify-between text-xs text-slate-500">
                <span>
                  Question {currentIndex + 1} of {questions.length}
                </span>
                <span>
                  {visiblePos + 1} / {visibleIndices.length} shown
                </span>
              </div>
              <Progress value={progressPct} className="h-1.5" />
            </div>

            <Card className="overflow-hidden border-0 shadow-lg">
              <div className={cn('bg-gradient-to-r px-4 py-3 text-white sm:px-5', cfg.banner)}>
                <div className="flex items-center gap-2">
                  <StatusIcon className="h-5 w-5 shrink-0" />
                  <span className="font-bold">{cfg.label}</span>
                  {meta?.timeTaken ? (
                    <span className="ml-auto flex items-center gap-1 text-xs text-white/90">
                      <Clock className="h-3.5 w-3.5" />
                      {formatReviewDuration(meta.timeTaken)}
                    </span>
                  ) : null}
                </div>
              </div>

              <CardContent className="space-y-4 p-4 sm:p-6">
                <div className="flex flex-wrap items-center gap-2">
                  <Badge variant="outline" className="font-semibold">
                    Q{currentIndex + 1}
                  </Badge>
                  <Badge variant="outline">{current.questionType?.toUpperCase()}</Badge>
                  {meta?.subject ? (
                    <Badge className="bg-indigo-100 text-indigo-800">{labelReviewSubject(meta.subject)}</Badge>
                  ) : null}
                  {meta?.chapter ? <Badge variant="secondary">{meta.chapter}</Badge> : null}
                  {meta?.difficulty ? (
                    <Badge variant="secondary" className="capitalize">
                      {meta.difficulty}
                    </Badge>
                  ) : null}
                  <Badge variant="outline">{current.marks} mark{current.marks === 1 ? '' : 's'}</Badge>
                </div>

                <p className="text-base font-medium leading-relaxed text-slate-900">{current.questionText}</p>
                {(current.questionImages?.length ? current.questionImages : current.questionImage ? [current.questionImage] : []).map((src) => (
                  <img key={src} src={src} alt="Question" className="max-h-72 rounded-lg object-contain" />
                ))}

                {displayOptions.length > 0 ? (
                  <div className="space-y-2">
                    {displayOptions.map((opt) => {
                      const selected = isAnswerSelected(opt.text, userAns);
                      const isCorrectOpt = opt.isCorrect;
                      return (
                        <div
                          key={opt.label}
                          className={cn(
                            'flex items-start gap-3 rounded-xl border-2 px-3 py-3 transition-colors',
                            isCorrectOpt && 'border-emerald-300 bg-emerald-50/80',
                            selected && !isCorrectOpt && 'border-red-300 bg-red-50/80',
                            !selected && !isCorrectOpt && 'border-slate-100 bg-slate-50/50',
                          )}
                        >
                          <span
                            className={cn(
                              'flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold',
                              isCorrectOpt && 'bg-emerald-600 text-white',
                              selected && !isCorrectOpt && 'bg-red-600 text-white',
                              !selected && !isCorrectOpt && 'bg-white text-slate-600 ring-1 ring-slate-200',
                            )}
                          >
                            {opt.label}
                          </span>
                          <div className="min-w-0 flex-1 pt-0.5">
                            {opt.text ? <p className="text-sm leading-relaxed text-slate-800">{opt.text}</p> : null}
                            {opt.image ? <img src={opt.image} alt="" className="mt-2 max-h-40 rounded-md object-contain" /> : null}
                            <div className="mt-1 flex flex-wrap gap-2">
                              {selected ? (
                                <span className="text-xs font-semibold text-indigo-700">Your choice</span>
                              ) : null}
                              {isCorrectOpt ? (
                                <span className="text-xs font-semibold text-emerald-700">Correct answer</span>
                              ) : null}
                            </div>
                          </div>
                          {isCorrectOpt ? (
                            <CheckCircle2 className="mt-1 h-5 w-5 shrink-0 text-emerald-600" />
                          ) : selected ? (
                            <XCircle className="mt-1 h-5 w-5 shrink-0 text-red-500" />
                          ) : (
                            <Circle className="mt-1 h-5 w-5 shrink-0 text-slate-200" />
                          )}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="grid gap-3 sm:grid-cols-2">
                    <AnswerCard
                      title="Your answer"
                      value={formatUserAnswer(userAns)}
                      tone={status === 'correct' ? 'success' : status === 'wrong' ? 'error' : 'neutral'}
                    />
                    <AnswerCard title="Correct answer" value={formatCorrectAnswer(current)} tone="success" />
                  </div>
                )}

                {current.explanation ? (
                  <div className="rounded-xl border border-amber-100 bg-gradient-to-br from-amber-50 to-orange-50 p-4">
                    <div className="mb-2 flex items-center gap-2 text-amber-800">
                      <Lightbulb className="h-4 w-4" />
                      <span className="text-sm font-bold">Explanation</span>
                    </div>
                    <p className="text-sm leading-relaxed text-amber-950">{current.explanation}</p>
                  </div>
                ) : null}

                {current.negativeMarks ? (
                  <p className="text-xs text-slate-500">
                    Negative marking: −{current.negativeMarks} for wrong answers
                  </p>
                ) : null}
              </CardContent>
            </Card>
          </>
        )}
      </div>

      <div className="fixed inset-x-0 bottom-0 z-10 border-t border-slate-200/80 bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/80">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-3 sm:px-6">
          <Button type="button" variant="outline" className="flex-1" disabled={visiblePos === 0} onClick={goPrev}>
            <ChevronLeft className="mr-1 h-4 w-4" />
            Previous
          </Button>
          <div className="hidden text-center text-xs font-medium text-slate-500 sm:block">
            <Sparkles className="mx-auto mb-0.5 h-4 w-4 text-indigo-400" />
            Review mode
          </div>
          <Button
            type="button"
            className="flex-1"
            disabled={visiblePos >= visibleIndices.length - 1}
            onClick={goNext}
          >
            Next
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function SummaryPill({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: 'emerald' | 'red' | 'slate';
}) {
  const styles = {
    emerald: 'border-emerald-100 bg-emerald-50 text-emerald-800',
    red: 'border-red-100 bg-red-50 text-red-800',
    slate: 'border-slate-200 bg-slate-50 text-slate-700',
  };
  return (
    <div className={cn('rounded-xl border px-3 py-2.5 text-center', styles[tone])}>
      <div className="text-xl font-extrabold">{value}</div>
      <div className="text-xs font-semibold opacity-80">{label}</div>
    </div>
  );
}

function AnswerCard({
  title,
  value,
  tone,
}: {
  title: string;
  value: string;
  tone: 'success' | 'error' | 'neutral';
}) {
  const styles = {
    success: 'border-emerald-200 bg-emerald-50',
    error: 'border-red-200 bg-red-50',
    neutral: 'border-slate-200 bg-slate-50',
  };
  const titleStyles = {
    success: 'text-emerald-700',
    error: 'text-red-700',
    neutral: 'text-slate-500',
  };
  const valueStyles = {
    success: 'text-emerald-900',
    error: 'text-red-900',
    neutral: 'text-slate-900',
  };
  return (
    <div className={cn('rounded-xl border p-3', styles[tone])}>
      <p className={cn('text-xs font-bold uppercase tracking-wide', titleStyles[tone])}>{title}</p>
      <p className={cn('mt-1 text-sm font-semibold', valueStyles[tone])}>{value}</p>
    </div>
  );
}

function ScrollQuestionGrid({
  questions,
  reviewList,
  visibleIndices,
  currentIndex,
  onSelect,
}: {
  questions: ExamQuestion[];
  reviewList: ReturnType<typeof buildQuestionReviewList>;
  visibleIndices: number[];
  currentIndex: number;
  onSelect: (index: number) => void;
}) {
  const visibleSet = new Set(visibleIndices);

  return (
    <div className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm">
      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Jump to question</p>
      <div className="flex flex-wrap gap-1.5">
        {questions.map((_, index) => {
          const status = reviewList[index]?.meta.status || 'not_answered';
          const isCurrent = index === currentIndex;
          const isVisible = visibleSet.has(index);
          return (
            <button
              key={index}
              type="button"
              disabled={!isVisible}
              onClick={() => onSelect(index)}
              className={cn(
                'flex h-9 w-9 items-center justify-center rounded-lg text-xs font-bold transition-all',
                isCurrent && 'ring-2 ring-indigo-500 ring-offset-1',
                !isVisible && 'opacity-25',
                isVisible && status === 'correct' && 'bg-emerald-100 text-emerald-800',
                isVisible && status === 'wrong' && 'bg-red-100 text-red-800',
                isVisible && status === 'not_answered' && 'bg-slate-100 text-slate-600',
              )}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}
