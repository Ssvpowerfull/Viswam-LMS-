import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type { ExamAdvancedAnalytics, ExamResult } from '@/lib/exam-api';
import {
  ArrowLeft,
  BarChart3,
  Brain,
  Clock,
  Lightbulb,
  Sparkles,
  Target,
  TrendingUp,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type Props = {
  examTitle: string;
  analytics: ExamAdvancedAnalytics;
  result?: ExamResult | null;
  onBack: () => void;
  onReview?: () => void;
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

function riskColor(level?: string) {
  if (level === 'High') return 'bg-red-100 text-red-800';
  if (level === 'Medium') return 'bg-amber-100 text-amber-800';
  return 'bg-emerald-100 text-emerald-800';
}

export function ExamAnalysisView({ examTitle, analytics, result, onBack, onReview }: Props) {
  const rec = analytics.recommendation;
  const subjects = analytics.visuals?.subjectPerformanceBars || analytics.timeEfficiency?.avgTimePerSubject || [];
  const chapters = (analytics.chapterWeakness || []).slice(0, 6);
  const concepts = analytics.conceptVsApplication || [];
  const observations = analytics.aiObservations || [];

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-indigo-50/40 pb-24">
      <div className="mx-auto max-w-2xl px-4 pt-4 sm:px-6 sm:pt-6">
        <div className="mb-4 flex items-center gap-3">
          <Button type="button" variant="ghost" size="icon" onClick={onBack}>
            <ArrowLeft className="h-5 w-5" />
          </Button>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">Exam analysis</p>
            <h1 className="truncate text-lg font-bold text-slate-900">{examTitle}</h1>
          </div>
        </div>

        <div className="mb-4 overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-5 text-white shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2 text-white/90">
                <Sparkles className="h-4 w-4" />
                <span className="text-sm font-semibold">Performance snapshot</span>
              </div>
              {result ? (
                <>
                  <p className="mt-2 text-4xl font-extrabold">{Math.round(result.percentage)}%</p>
                  <p className="mt-1 text-sm text-white/85">
                    {result.obtainedMarks}/{result.totalMarks} marks · {result.correctAnswers} correct
                  </p>
                </>
              ) : (
                <p className="mt-3 text-sm text-white/85">Deep insights from your latest attempt</p>
              )}
            </div>
            {rec?.riskLevel ? (
              <Badge className={cn('shrink-0 border-0', riskColor(rec.riskLevel))}>{rec.riskLevel} focus</Badge>
            ) : null}
          </div>
          {rec?.strategy ? <p className="mt-4 text-sm leading-relaxed text-white/90">{rec.strategy}</p> : null}
        </div>

        {subjects.length > 0 ? (
          <Card className="mb-4 border-0 shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <BarChart3 className="h-5 w-5 text-indigo-600" />
                Subject performance
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {subjects.map((row) => {
                const acc = Math.round(Number(row.accuracy) || 0);
                return (
                  <div key={row.subject}>
                    <div className="mb-1 flex items-center justify-between text-sm">
                      <span className="font-semibold capitalize text-slate-800">{labelSubject(row.subject)}</span>
                      <span className="text-slate-500">
                        {acc}% · ~{Math.round(Number(row.avgTime) || 0)}s avg
                      </span>
                    </div>
                    <Progress value={acc} className="h-2.5" />
                  </div>
                );
              })}
            </CardContent>
          </Card>
        ) : null}

        {concepts.length > 0 ? (
          <Card className="mb-4 border-0 shadow-md">
            <CardHeader className="pb-2">
              <CardTitle className="flex items-center gap-2 text-base">
                <Brain className="h-5 w-5 text-violet-600" />
                Concept vs application
              </CardTitle>
            </CardHeader>
            <CardContent className="grid grid-cols-2 gap-3">
              {concepts.map((row) => (
                <div
                  key={row.type}
                  className="rounded-xl border border-slate-100 bg-gradient-to-br from-white to-slate-50 p-3"
                >
                  <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{row.type}</p>
                  <p className="mt-1 text-2xl font-extrabold text-slate-900">{Math.round(row.accuracy)}%</p>
                  <p className="mt-1 text-xs text-slate-500">
                    {row.correct}✓ · {row.wrong}✗ · {row.notAnswered} skipped
                  </p>
                </div>
              ))}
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
              <StatPill label="Total time" value={`${Math.round(analytics.timeEfficiency.totalTimeTaken / 60)}m`} />
              <StatPill
                label="Time on wrong Qs"
                value={`${Math.round(analytics.timeEfficiency.timeWastedOnWrongQuestions / 60)}m`}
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
                  <Badge variant="outline">{Math.round(row.accuracy)}%</Badge>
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
                Insights
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {observations.map((line, i) => (
                <p key={i} className="rounded-xl bg-emerald-50 px-3 py-2 text-sm leading-relaxed text-emerald-900">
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
                Recommended plan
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
          <Button type="button" variant="outline" className="flex-1" onClick={onBack}>
            Back to exams
          </Button>
        </div>
      </div>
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
