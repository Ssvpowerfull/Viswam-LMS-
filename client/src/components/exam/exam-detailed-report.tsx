import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type { ExamAdvancedAnalytics, ExamRanking, ExamResult } from '@/lib/exam-api';
import {
  ArrowLeft,
  Award,
  BarChart3,
  Brain,
  CheckCircle2,
  Clock,
  Lightbulb,
  Sparkles,
  Target,
  Timer,
  TrendingUp,
  Trophy,
  XCircle,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type Props = {
  examTitle: string;
  result: ExamResult;
  analytics: ExamAdvancedAnalytics;
  ranking?: ExamRanking | null;
  onBack: () => void;
  onReview?: () => void;
  onRetake?: () => void;
};

const SUBJECT_LABEL: Record<string, string> = {
  maths: 'Maths',
  physics: 'Physics',
  chemistry: 'Chemistry',
  biology: 'Biology',
};

function labelSubject(s: string) {
  return SUBJECT_LABEL[s.toLowerCase()] || s;
}

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

function riskColor(level?: string) {
  if (level === 'High') return 'bg-red-100 text-red-800';
  if (level === 'Medium') return 'bg-amber-100 text-amber-800';
  return 'bg-emerald-100 text-emerald-800';
}

export function ExamDetailedReportView({
  examTitle,
  result,
  analytics,
  ranking,
  onBack,
  onReview,
  onRetake,
}: Props) {
  const pct = Math.round(result.percentage || 0);
  const pass = pct >= 40;
  const rec = analytics.recommendation;
  const subjects =
    analytics.visuals?.subjectPerformanceBars ||
    analytics.timeEfficiency?.avgTimePerSubject ||
    [];
  const chapters = (analytics.chapterWeakness || []).slice(0, 8);
  const concepts = analytics.conceptVsApplication || [];
  const observations = analytics.aiObservations || [];
  const outcomePie = analytics.visuals?.outcomePie || [
    { name: 'Correct', value: result.correctAnswers },
    { name: 'Wrong', value: result.wrongAnswers },
    { name: 'Skipped', value: result.unattempted },
  ];
  const totalOutcome = outcomePie.reduce((s, o) => s + (Number(o.value) || 0), 0) || 1;
  const difficulties = (analytics.difficultyTimeIntelligence || []).filter(
    (d) => (d as { totalQuestions?: number }).totalQuestions,
  );

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-indigo-50/50 pb-24">
      <div className="mx-auto max-w-2xl px-4 pt-4 sm:px-6 sm:pt-6">
        <div className="mb-4 flex items-center gap-3">
          <Button type="button" variant="ghost" size="icon" onClick={onBack}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Exam report</p>
            <h1 className="truncate text-lg font-bold text-slate-900">{examTitle}</h1>
          </div>
        </div>

        <div
          className={cn(
            'mb-4 overflow-hidden rounded-2xl p-5 text-white shadow-xl',
            pass
              ? 'bg-gradient-to-br from-emerald-500 via-teal-600 to-cyan-600'
              : 'bg-gradient-to-br from-orange-500 via-rose-500 to-red-600',
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-white/90">
                <Trophy className="h-4 w-4" />
                <span className="text-sm font-semibold">Overall score</span>
              </div>
              <p className="mt-2 text-5xl font-extrabold">{pct}%</p>
              <p className="mt-1 text-sm text-white/90">
                {result.obtainedMarks}/{result.totalMarks} marks · Attempt {result.attemptNumber ?? 1}
              </p>
              <p className="mt-1 text-xs text-white/75">
                Completed {new Date(result.completedAt).toLocaleString()}
              </p>
            </div>
            {rec?.riskLevel ? (
              <Badge className={cn('shrink-0 border-0', riskColor(rec.riskLevel))}>{rec.riskLevel} focus</Badge>
            ) : null}
          </div>
          {rec?.strategy ? <p className="mt-4 text-sm leading-relaxed text-white/90">{rec.strategy}</p> : null}
        </div>

        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <MiniStat icon={CheckCircle2} label="Correct" value={result.correctAnswers} tone="emerald" />
          <MiniStat icon={XCircle} label="Wrong" value={result.wrongAnswers} tone="red" />
          <MiniStat icon={Target} label="Skipped" value={result.unattempted} tone="slate" />
          <MiniStat icon={Clock} label="Time" value={formatDuration(result.timeTaken)} tone="blue" />
        </div>

        {ranking ? (
          <Card className="mb-4 border-0 shadow-md">
            <CardContent className="flex items-center gap-4 p-4">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-100">
                <Award className="h-6 w-6 text-amber-600" />
              </div>
              <div className="flex-1">
                <p className="text-sm font-semibold text-slate-900">Class ranking</p>
                <p className="text-2xl font-extrabold text-slate-900">
                  #{ranking.rank}
                  <span className="text-base font-normal text-slate-500"> / {ranking.totalStudents}</span>
                </p>
                <p className="text-xs text-slate-500">{ranking.percentile}th percentile</p>
              </div>
              <Badge className="bg-amber-100 text-amber-800">Top {100 - ranking.percentile}%</Badge>
            </CardContent>
          </Card>
        ) : null}

        <Card className="mb-4 border-0 shadow-md">
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-5 w-5 text-indigo-600" />
              Answer distribution
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {outcomePie.map((slice) => {
              const val = Number(slice.value) || 0;
              const barPct = Math.round((val / totalOutcome) * 100);
              const color =
                slice.name === 'Correct'
                  ? 'bg-emerald-500'
                  : slice.name === 'Wrong'
                    ? 'bg-red-500'
                    : 'bg-slate-400';
              return (
                <div key={slice.name}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="font-medium text-slate-800">{slice.name}</span>
                    <span className="text-slate-500">
                      {val} ({barPct}%)
                    </span>
                  </div>
                  <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                    <div className={cn('h-full rounded-full', color)} style={{ width: `${barPct}%` }} />
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        {(subjects.length > 0 || result.subjectWiseScore) && (
          <Card className="mb-4 border-0 shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Sparkles className="h-5 w-5 text-violet-600" />
                Subject-wise performance
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {subjects.length > 0
                ? subjects.map((row) => {
                    const acc = Math.round(Number(row.accuracy) || 0);
                    return (
                      <div key={row.subject}>
                        <div className="mb-1 flex justify-between text-sm">
                          <span className="font-semibold capitalize text-slate-800">{labelSubject(row.subject)}</span>
                          <span className="text-slate-500">
                            {acc}% · ~{Math.round(Number(row.avgTime) || 0)}s per Q
                          </span>
                        </div>
                        <Progress value={acc} className="h-2.5" />
                      </div>
                    );
                  })
                : result.subjectWiseScore
                  ? Object.entries(result.subjectWiseScore).map(([sub, sc]) => {
                      const subPct = sc.total > 0 ? Math.round((sc.correct / sc.total) * 100) : 0;
                      return (
                        <div key={sub}>
                          <div className="mb-1 flex justify-between text-sm">
                            <span className="font-semibold capitalize">{sub}</span>
                            <span className="text-slate-500">
                              {sc.correct}/{sc.total} · {sc.marks} marks
                            </span>
                          </div>
                          <Progress value={subPct} className="h-2.5" />
                        </div>
                      );
                    })
                  : null}
            </CardContent>
          </Card>
        )}

        {concepts.length > 0 ? (
          <Card className="mb-4 border-0 shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Brain className="h-5 w-5 text-indigo-600" />
                Concept vs application
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              {concepts.map((row) => (
                <div
                  key={row.type}
                  className="rounded-xl border border-slate-100 bg-gradient-to-br from-white to-indigo-50/50 p-4"
                >
                  <p className="text-xs font-bold uppercase tracking-wide text-slate-500">{row.type}</p>
                  <p className="mt-1 text-3xl font-extrabold text-slate-900">{Math.round(row.accuracy)}%</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {row.correct} correct · {row.wrong} wrong · {row.notAnswered} skipped
                  </p>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {difficulties.length > 0 ? (
          <Card className="mb-4 border-0 shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Timer className="h-5 w-5 text-sky-600" />
                Difficulty breakdown
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {difficulties.map((row) => {
                const d = row as {
                  difficulty: string;
                  totalQuestions: number;
                  correctAnswered?: { count: number };
                  wrongAnswered?: { count: number };
                };
                const correct = d.correctAnswered?.count ?? 0;
                const wrong = d.wrongAnswered?.count ?? 0;
                const total = d.totalQuestions || correct + wrong || 1;
                const acc = Math.round((correct / total) * 100);
                return (
                  <div
                    key={d.difficulty}
                    className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5"
                  >
                    <div>
                      <p className="text-sm font-semibold capitalize text-slate-800">{d.difficulty}</p>
                      <p className="text-xs text-slate-500">
                        {correct}✓ · {wrong}✗ · {total} questions
                      </p>
                    </div>
                    <Badge variant="outline">{acc}%</Badge>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        {analytics.timeEfficiency ? (
          <Card className="mb-4 border-0 shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="h-5 w-5 text-sky-600" />
                Time efficiency
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3 text-sm">
              <StatPill label="Total time" value={formatDuration(analytics.timeEfficiency.totalTimeTaken)} />
              <StatPill
                label="Time on wrong Qs"
                value={formatDuration(analytics.timeEfficiency.timeWastedOnWrongQuestions)}
              />
              <StatPill label="Slowest subject" value={labelSubject(analytics.timeEfficiency.slowestSubject)} />
              <StatPill label="Fastest subject" value={labelSubject(analytics.timeEfficiency.fastestSubject)} />
            </CardContent>
          </Card>
        ) : null}

        {chapters.length > 0 ? (
          <Card className="mb-4 border-0 shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Target className="h-5 w-5 text-rose-600" />
                Chapters to improve
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {chapters.map((row) => (
                <div
                  key={`${row.subject}-${row.chapter}`}
                  className="flex items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-slate-800">{row.chapter}</p>
                    <p className="text-xs capitalize text-slate-500">{labelSubject(row.subject)}</p>
                  </div>
                  <Badge variant={row.accuracy < 50 ? 'destructive' : 'outline'}>
                    {Math.round(row.accuracy)}%
                  </Badge>
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {observations.length > 0 ? (
          <Card className="mb-4 border-0 shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <TrendingUp className="h-5 w-5 text-emerald-600" />
                Performance insights
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {observations.map((line, i) => (
                <p key={i} className="rounded-xl bg-emerald-50 px-3 py-2.5 text-sm leading-relaxed text-emerald-900">
                  {line}
                </p>
              ))}
            </CardContent>
          </Card>
        ) : null}

        {rec?.actionPlan ? (
          <Card className="mb-4 border-0 shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Lightbulb className="h-5 w-5 text-amber-500" />
                Recommended study plan
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4 text-sm text-slate-700">
              {rec.focusAreas?.length ? (
                <div>
                  <p className="mb-2 font-semibold text-slate-900">Focus areas</p>
                  <div className="flex flex-wrap gap-2">
                    {rec.focusAreas.map((area) => (
                      <Badge key={area} variant="secondary">
                        {area}
                      </Badge>
                    ))}
                  </div>
                </div>
              ) : null}
              {(['today', 'thisWeek', 'beforeNextExam'] as const).map((key) => {
                const items = rec.actionPlan?.[key];
                if (!items?.length) return null;
                const title =
                  key === 'today' ? 'Today' : key === 'thisWeek' ? 'This week' : 'Before next exam';
                return (
                  <div key={key}>
                    <p className="mb-1 font-semibold text-slate-900">{title}</p>
                    <ul className="list-disc space-y-1 pl-5 text-slate-600">
                      {items.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ul>
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          {onReview ? (
            <Button type="button" className="flex-1" onClick={onReview}>
              Review answers
            </Button>
          ) : null}
          {onRetake ? (
            <Button type="button" variant="outline" className="flex-1" onClick={onRetake}>
              Retake exam
            </Button>
          ) : null}
          <Button type="button" variant="outline" className="flex-1" onClick={onBack}>
            Back to exams
          </Button>
        </div>
      </div>
    </div>
  );
}

function MiniStat({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: typeof CheckCircle2;
  label: string;
  value: string | number;
  tone: 'emerald' | 'red' | 'slate' | 'blue';
}) {
  const tones = {
    emerald: 'text-emerald-600 bg-emerald-50',
    red: 'text-red-600 bg-red-50',
    slate: 'text-slate-600 bg-slate-100',
    blue: 'text-blue-600 bg-blue-50',
  };
  return (
    <div className={cn('rounded-xl p-3 text-center', tones[tone])}>
      <Icon className="mx-auto mb-1 h-5 w-5" />
      <div className="text-lg font-bold text-slate-900">{value}</div>
      <div className="text-xs font-medium opacity-80">{label}</div>
    </div>
  );
}

function StatPill({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-slate-100 bg-slate-50 p-3">
      <p className="text-xs text-slate-500">{label}</p>
      <p className="mt-0.5 font-bold capitalize text-slate-900">{value}</p>
    </div>
  );
}
