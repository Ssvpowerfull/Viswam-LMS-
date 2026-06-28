import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';
import type { ExamResult, ExamRanking } from '@/lib/exam-api';
import { Award, BarChart3, CheckCircle, Clock, Target, Trophy, XCircle } from 'lucide-react';

type Props = {
  result: ExamResult;
  ranking?: ExamRanking | null;
  onReview: () => void;
  onAnalysis?: () => void;
  onBack: () => void;
  onRetake?: () => void;
};

function formatDuration(sec: number) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m > 0 ? `${m}m ${s}s` : `${s}s`;
}

export function ExamResultsView({ result, ranking, onReview, onAnalysis, onBack, onRetake }: Props) {
  const pct = Math.round(result.percentage || 0);
  const pass = pct >= 40;

  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4 pb-24 sm:p-6">
      <Card className="overflow-hidden border-0 shadow-lg">
        <div
          className={`px-6 py-8 text-center text-white ${pass ? 'bg-gradient-to-br from-emerald-500 to-teal-600' : 'bg-gradient-to-br from-orange-500 to-red-500'}`}
        >
          <Trophy className="mx-auto mb-3 h-12 w-12 opacity-90" />
          <h1 className="text-xl font-bold sm:text-2xl">{result.examTitle}</h1>
          <p className="mt-1 text-sm text-white/80">Attempt {result.attemptNumber ?? 1}</p>
          <div className="mt-4 text-5xl font-extrabold">{pct}%</div>
          <p className="mt-1 text-sm text-white/90">
            {result.obtainedMarks} / {result.totalMarks} marks
          </p>
        </div>
        <CardContent className="grid grid-cols-2 gap-3 p-4 sm:grid-cols-4">
          <Stat icon={CheckCircle} label="Correct" value={result.correctAnswers} color="text-emerald-600" />
          <Stat icon={XCircle} label="Wrong" value={result.wrongAnswers} color="text-red-600" />
          <Stat icon={Target} label="Skipped" value={result.unattempted} color="text-slate-600" />
          <Stat icon={Clock} label="Time" value={formatDuration(result.timeTaken)} color="text-blue-600" />
        </CardContent>
      </Card>

      {ranking ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <Award className="h-5 w-5 text-amber-500" />
              Your ranking
            </CardTitle>
          </CardHeader>
          <CardContent className="flex items-center justify-between">
            <div>
              <div className="text-2xl font-bold text-slate-900">
                #{ranking.rank}
                <span className="text-base font-normal text-slate-500"> / {ranking.totalStudents}</span>
              </div>
              <p className="text-sm text-slate-500">{ranking.percentile}th percentile</p>
            </div>
            <Badge className="bg-amber-100 text-amber-800">Top {100 - ranking.percentile}%</Badge>
          </CardContent>
        </Card>
      ) : null}

      {result.subjectWiseScore && Object.keys(result.subjectWiseScore).length > 0 ? (
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="flex items-center gap-2 text-base">
              <BarChart3 className="h-5 w-5" />
              Subject breakdown
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {Object.entries(result.subjectWiseScore).map(([sub, sc]) => {
              const subPct = sc.total > 0 ? Math.round((sc.correct / sc.total) * 100) : 0;
              return (
                <div key={sub}>
                  <div className="mb-1 flex justify-between text-sm">
                    <span className="capitalize font-medium">{sub}</span>
                    <span className="text-slate-500">
                      {sc.correct}/{sc.total} · {sc.marks} marks
                    </span>
                  </div>
                  <Progress value={subPct} className="h-2" />
                </div>
              );
            })}
          </CardContent>
        </Card>
      ) : null}

      <div className="flex flex-col gap-2 sm:flex-row">
        {onAnalysis ? (
          <Button type="button" className="flex-1 bg-indigo-600 hover:bg-indigo-700" onClick={onAnalysis}>
            View exam analysis
          </Button>
        ) : null}
        <Button type="button" variant={onAnalysis ? 'outline' : 'default'} className="flex-1" onClick={onReview}>
          Review answers
        </Button>
        {onRetake ? (
          <Button type="button" variant="outline" className="flex-1" onClick={onRetake}>
            Retake exam
          </Button>
        ) : null}
        <Button type="button" variant="ghost" onClick={onBack}>
          Back to exams
        </Button>
      </div>
    </div>
  );
}

function Stat({
  icon: Icon,
  label,
  value,
  color,
}: {
  icon: typeof CheckCircle;
  label: string;
  value: string | number;
  color: string;
}) {
  return (
    <div className="text-center">
      <Icon className={`mx-auto mb-1 h-5 w-5 ${color}`} />
      <div className="text-lg font-bold text-slate-900">{value}</div>
      <div className="text-xs text-slate-500">{label}</div>
    </div>
  );
}
