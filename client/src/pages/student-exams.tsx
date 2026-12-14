import { LoadError } from '@/components/LoadError';
import { loadErrorMessage } from '@/lib/http-error';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'wouter';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ExamTakeFlow } from '@/components/exam/exam-take-flow';
import { ExamDetailedReportView } from '@/components/exam/exam-detailed-report';
import { ExamReviewView } from '@/components/exam/exam-review';
import { usePageTitle } from '@/hooks/use-page-title';
import { useToast } from '@/hooks/use-toast';
import { getUser } from '@/lib/auth-utils';
import { getExamClassLabelsForStudent } from '@/lib/exam-classes';
import {
  fetchExamAdvancedAnalytics,
  fetchExamRanking,
  fetchExamReview,
  fetchStudentExam,
  fetchStudentExamResults,
  fetchStudentExams,
  fetchStudentRankings,
  type Exam,
  type ExamRanking,
  type ExamResult,
  type ExamAdvancedAnalytics,
  type SubmitExamResponse,
} from '@/lib/exam-api';
import { isDesktopApp } from '@/lib/is-desktop-app';
import { StudentBottomNav } from '@/components/learning-ecosystem';
import {
  Award,
  Calendar,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Loader2,
  Play,
  RefreshCw,
  Trophy,
} from 'lucide-react';
import { cn } from '@/lib/utils';

type Screen = 'list' | 'take' | 'report' | 'review';

function examStatus(exam: Exam): 'available' | 'upcoming' | 'expired' {
  const now = Date.now();
  const start = new Date(exam.startDate).getTime();
  const end = new Date(exam.endDate).getTime();
  if (now < start) return 'upcoming';
  if (now > end) return 'expired';
  return 'available';
}

function examTypeBadge(type: string) {
  const colors: Record<string, string> = {
    mains: 'bg-blue-100 text-blue-800',
    advanced: 'bg-purple-100 text-purple-800',
    weekend: 'bg-amber-100 text-amber-800',
    practice: 'bg-emerald-100 text-emerald-800',
  };
  return colors[type] || 'bg-slate-100 text-slate-800';
}

export default function StudentExamsPage() {
  usePageTitle('Exams');
  const { toast } = useToast();
  const desktopApp = isDesktopApp();
  const user = getUser();
  const userClass = user?.classNumber || user?.assignedClass;

  const [tab, setTab] = useState('available');
  const [programme, setProgramme] = useState('all');
  const [exams, setExams] = useState<Exam[]>([]);
  const [results, setResults] = useState<ExamResult[]>([]);
  const [rankings, setRankings] = useState<ExamRanking[]>([]);
  const [loading, setLoading] = useState(true);
  const [screen, setScreen] = useState<Screen>('list');
  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [reviewData, setReviewData] = useState<{ result: ExamResult; questions: Exam['questions'] } | null>(null);
  const [reportData, setReportData] = useState<ExamAdvancedAnalytics | null>(null);
  const [reportMeta, setReportMeta] = useState<{
    examId: string;
    examTitle: string;
    result: ExamResult;
    ranking: ExamRanking | null;
  } | null>(null);
  const [reportLoading, setReportLoading] = useState(false);
  const hasLoaded = useRef(false);

  // Each list loads on its own so one failing read only marks its own tab as failed (HUI-078).
  const [loadErrors, setLoadErrors] = useState<{ exams?: string; results?: string; rankings?: string }>({});
  const load = useCallback(async () => {
    if (!hasLoaded.current) setLoading(true);
    const [examRes, resultRes, rankRes] = await Promise.allSettled([
      fetchStudentExams(),
      fetchStudentExamResults(),
      fetchStudentRankings(),
    ]);
    if (examRes.status === 'fulfilled') setExams(Array.isArray(examRes.value) ? examRes.value : []);
    if (resultRes.status === 'fulfilled') setResults(Array.isArray(resultRes.value) ? resultRes.value : []);
    if (rankRes.status === 'fulfilled') setRankings(Array.isArray(rankRes.value) ? rankRes.value : []);
    setLoadErrors({
      exams: examRes.status === 'rejected' ? loadErrorMessage(examRes.reason, 'exams') : undefined,
      results: resultRes.status === 'rejected' ? loadErrorMessage(resultRes.reason, 'your results') : undefined,
      rankings: rankRes.status === 'rejected' ? loadErrorMessage(rankRes.reason, 'rankings') : undefined,
    });
    hasLoaded.current = true;
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [load]);

  const attemptsByExam = useMemo(() => {
    const map = new Map<string, number>();
    results.forEach((r) => {
      const id = String(r.examId);
      map.set(id, (map.get(id) || 0) + 1);
    });
    return map;
  }, [results]);

  const programmes = useMemo(() => {
    const codes = new Set<string>();
    exams.forEach((exam) => {
      if (exam.productCode) codes.add(exam.productCode);
    });
    return [...codes];
  }, [exams]);

  const inProgramme = (exam: Exam) => programme === 'all' || exam.productCode === programme;

  const availableExams = useMemo(
    () =>
      exams.filter((e) => {
        if (!inProgramme(e)) return false;
        const st = examStatus(e);
        if (st !== 'available') return false;
        const attempts = attemptsByExam.get(e._id) || 0;
        return attempts < (e.maxAttempts || 1);
      }),
    [exams, attemptsByExam, programme],
  );

  const upcomingExams = useMemo(
    () => exams.filter((e) => inProgramme(e) && examStatus(e) === 'upcoming'),
    [exams, programme],
  );

  const startExam = async (exam: Exam) => {
    try {
      const full = await fetchStudentExam(exam._id);
      if (!full.questions?.length) {
        toast({ title: 'Exam not ready', description: 'Questions have not been uploaded yet.', variant: 'destructive' });
        return;
      }
      setActiveExam(full);
      setScreen('take');
    } catch (e) {
      toast({ title: 'Could not start exam', description: String(e), variant: 'destructive' });
    }
  };

  const openReport = async (examId: string, examTitle: string, result: ExamResult) => {
    setReportLoading(true);
    try {
      const [analytics, ranking] = await Promise.all([
        fetchExamAdvancedAnalytics(examId),
        fetchExamRanking(examId).catch(() => null),
      ]);
      setReportMeta({ examId, examTitle, result, ranking });
      setReportData(analytics);
      setScreen('report');
    } catch (e) {
      toast({ title: 'Report unavailable', description: String(e), variant: 'destructive' });
    } finally {
      setReportLoading(false);
    }
  };

  const handleSubmitted = async (result: SubmitExamResponse) => {
    await load();
    await openReport(result.examId, result.examTitle, result);
  };

  const openReview = async (examId: string, resultId?: string) => {
    try {
      const data = await fetchExamReview(examId, resultId);
      setReviewData({ result: data.result, questions: data.questions });
      setScreen('review');
    } catch (e) {
      toast({ title: 'Review unavailable', description: String(e), variant: 'destructive' });
    }
  };

  const canRetake = (exam: Exam) => {
    const st = examStatus(exam);
    if (st !== 'available') return false;
    const attempts = attemptsByExam.get(exam._id) || 0;
    return attempts < (exam.maxAttempts || 1);
  };

  if (screen === 'take' && activeExam) {
    return (
      <ExamTakeFlow exam={activeExam} onSubmitted={(r) => void handleSubmitted(r)} />
    );
  }

  if (reportLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50">
        <div className="text-center">
          <Loader2 className="mx-auto h-10 w-10 animate-spin text-indigo-600" />
          <p className="mt-3 text-sm font-medium text-slate-600">Building your exam report…</p>
        </div>
      </div>
    );
  }

  if (screen === 'report' && reportData && reportMeta) {
    return (
      <ExamDetailedReportView
        examTitle={reportMeta.examTitle}
        result={reportMeta.result}
        analytics={reportData}
        ranking={reportMeta.ranking}
        onBack={() => {
          setScreen('list');
          setReportData(null);
          setReportMeta(null);
        }}
        onReview={() => void openReview(reportMeta.examId, reportMeta.result._id)}
        onRetake={
          activeExam && canRetake(activeExam) ? () => void startExam(activeExam) : undefined
        }
      />
    );
  }

  if (screen === 'review' && reviewData) {
    return (
      <ExamReviewView
        result={reviewData.result}
        questions={reviewData.questions || []}
        examTitle={reviewData.result.examTitle}
        onBack={() => setScreen('list')}
      />
    );
  }

  return (
    <div className={cn('min-h-screen bg-gradient-to-b from-indigo-50/50 via-slate-50 to-white', desktopApp ? 'pb-24' : 'pb-24 md:pb-8')}>
      <div className="mx-auto max-w-3xl px-4 pt-4 sm:px-6 sm:pt-6">
        <div className="mb-5 overflow-hidden rounded-2xl bg-gradient-to-br from-indigo-600 via-violet-600 to-fuchsia-600 p-5 text-white shadow-lg">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h1 className="text-xl font-bold sm:text-2xl">Online Exams</h1>
              <p className="mt-1 text-sm text-white/85">Practice, compete, and track your performance</p>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              className="shrink-0 border-0 bg-white/15 text-white hover:bg-white/25"
              onClick={() => void load()}
              disabled={loading || reportLoading}
            >
              <RefreshCw className={cn('h-4 w-4', (loading || reportLoading) && 'animate-spin')} />
            </Button>
          </div>
        </div>

        {programmes.length > 0 ? (
          <div className="mb-4 flex flex-wrap gap-2">
            <Button type="button" size="sm" variant={programme === 'all' ? 'default' : 'outline'} onClick={() => setProgramme('all')}>
              All programmes
            </Button>
            {programmes.map((code) => (
              <Button key={code} type="button" size="sm" variant={programme === code ? 'default' : 'outline'} onClick={() => setProgramme(code)}>
                {code}
              </Button>
            ))}
          </div>
        ) : null}

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="h-8 w-8 animate-spin text-slate-400" />
          </div>
        ) : (
          <Tabs value={tab} onValueChange={setTab}>
            <TabsList className="mb-4 grid h-auto w-full grid-cols-2 gap-1 p-1 sm:grid-cols-4">
              <TabsTrigger value="available">Available</TabsTrigger>
              <TabsTrigger value="upcoming">Upcoming</TabsTrigger>
              <TabsTrigger value="attempted">Attempted</TabsTrigger>
              <TabsTrigger value="rankings">Rankings</TabsTrigger>
            </TabsList>

            <TabsContent value="available" className="space-y-3">
              {loadErrors.exams ? (
                <LoadError message={loadErrors.exams} onRetry={() => void load()} />
              ) : availableExams.length === 0 ? (
                <EmptyState message="No exams available right now." />
              ) : (
                availableExams.map((exam) => (
                  <ExamCard
                    key={exam._id}
                    exam={exam}
                    userClass={userClass}
                    attempts={attemptsByExam.get(exam._id) || 0}
                    onStart={() => void startExam(exam)}
                  />
                ))
              )}
            </TabsContent>

            <TabsContent value="upcoming" className="space-y-3">
              {loadErrors.exams ? (
                <LoadError message={loadErrors.exams} onRetry={() => void load()} />
              ) : upcomingExams.length === 0 ? (
                <EmptyState message="No upcoming exams scheduled." />
              ) : (
                upcomingExams.map((exam) => (
                  <ExamCard key={exam._id} exam={exam} userClass={userClass} upcoming />
                ))
              )}
            </TabsContent>

            <TabsContent value="attempted" className="space-y-3">
              {loadErrors.results ? (
                <LoadError message={loadErrors.results} onRetry={() => void load()} />
              ) : results.length === 0 ? (
                <EmptyState message="You haven't attempted any exams yet." />
              ) : (
                results.map((r) => (
                  <Card key={r._id} className="border-slate-200/80">
                    <CardContent className="flex items-center justify-between gap-3 p-4">
                      <div className="min-w-0">
                        <div className="truncate font-semibold text-slate-900">{r.examTitle}</div>
                        <div className="mt-1 flex flex-wrap gap-2 text-xs text-slate-500">
                          <span>{Math.round(r.percentage)}%</span>
                          <span>·</span>
                          <span>
                            {r.obtainedMarks}/{r.totalMarks} marks
                          </span>
                          <span>·</span>
                          <span>Attempt {r.attemptNumber ?? 1}</span>
                          {r.evaluationStatus === 'pending_manual' ? <span>· Descriptive answers are being marked</span> : null}
                        </div>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        disabled={reportLoading}
                        onClick={() => void openReport(String(r.examId), r.examTitle, r)}
                      >
                        View report
                      </Button>
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>

            <TabsContent value="rankings" className="space-y-3">
              {loadErrors.rankings ? (
                <LoadError message={loadErrors.rankings} onRetry={() => void load()} />
              ) : rankings.length === 0 ? (
                <EmptyState message="Complete an exam to see your rankings." />
              ) : (
                rankings.map((r) => (
                  <Card key={`${r.examId}-${r.resultId || r.completedAt}`} className="border-slate-200/80">
                    <CardContent className="flex items-center gap-3 p-4">
                      <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-amber-100">
                        <Award className="h-5 w-5 text-amber-600" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-semibold">{r.examTitle}</div>
                        <div className="text-xs text-slate-500">
                          Rank #{r.rank} of {r.totalStudents} · {r.percentile}th percentile
                        </div>
                      </div>
                      <Badge>{Math.round(r.percentage)}%</Badge>
                    </CardContent>
                  </Card>
                ))
              )}
            </TabsContent>
          </Tabs>
        )}

        {!desktopApp && (
          <div className="mt-6 text-center">
            <Link href="/dashboard" className="text-sm text-slate-500 hover:text-slate-800">
              ← Back to dashboard
            </Link>
          </div>
        )}
      </div>
      {!desktopApp && <StudentBottomNav />}
    </div>
  );
}

function EmptyState({ message }: { message: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-slate-200 py-16 text-center">
      <ClipboardCheck className="mx-auto mb-3 h-10 w-10 text-slate-300" />
      <p className="text-sm text-slate-500">{message}</p>
    </div>
  );
}

function ExamCard({
  exam,
  userClass,
  attempts = 0,
  upcoming,
  onStart,
}: {
  exam: Exam;
  userClass?: string;
  attempts?: number;
  upcoming?: boolean;
  onStart?: () => void;
}) {
  const labels = getExamClassLabelsForStudent(exam, userClass);
  const qCount = exam.questions?.length || exam.totalQuestions || 0;

  return (
    <Card className="overflow-hidden border-slate-200/80 shadow-sm transition-shadow hover:shadow-md">
      <CardContent className="p-4 sm:p-5">
        <div className="mb-2 flex flex-wrap items-center gap-2">
          {exam.productCode ? <Badge>{exam.productCode}</Badge> : null}
          <Badge className={examTypeBadge(exam.examType)}>{exam.examType}</Badge>
          {labels.map((l) => (
            <Badge key={l} variant="outline">
              Class {l}
            </Badge>
          ))}
        </div>
        <h3 className="text-base font-bold text-slate-900 sm:text-lg">{exam.title}</h3>
        {exam.description ? <p className="mt-1 line-clamp-2 text-sm text-slate-500">{exam.description}</p> : null}
        <div className="mt-3 flex flex-wrap gap-3 text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5" />
            {exam.duration} min
          </span>
          <span className="flex items-center gap-1">
            <ClipboardCheck className="h-3.5 w-3.5" />
            {qCount} questions
          </span>
          <span className="flex items-center gap-1">
            <Calendar className="h-3.5 w-3.5" />
            {new Date(exam.startDate).toLocaleDateString()} – {new Date(exam.endDate).toLocaleDateString()}
          </span>
          {!upcoming && (
            <span className="flex items-center gap-1">
              <Trophy className="h-3.5 w-3.5" />
              {attempts}/{exam.maxAttempts} attempts
            </span>
          )}
        </div>
        {!upcoming && onStart ? (
          <Button type="button" className="mt-4 w-full sm:w-auto" onClick={onStart}>
            <Play className="mr-2 h-4 w-4" />
            Start exam
            <ChevronRight className="ml-1 h-4 w-4" />
          </Button>
        ) : upcoming ? (
          <p className="mt-3 text-xs font-medium text-amber-700">Opens {new Date(exam.startDate).toLocaleString()}</p>
        ) : null}
      </CardContent>
    </Card>
  );
}
