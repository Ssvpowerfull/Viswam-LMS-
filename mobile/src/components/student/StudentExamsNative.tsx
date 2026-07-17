import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { LoadingView } from '@/src/components/LoadingView';
import { ExamDetailedReportNative } from '@/src/components/student/ExamDetailedReportNative';
import { ExamReviewNative } from '@/src/components/student/ExamReviewNative';
import {
  examWindowStatus,
  fetchExamAdvancedAnalytics,
  fetchExamRanking,
  fetchExamReview,
  fetchStudentExam,
  fetchStudentExamsBootstrap,
  getCachedStudentExamsBootstrap,
  submitExamResult,
  type Exam,
  type ExamAdvancedAnalytics,
  type ExamQuestion,
  type ExamResult,
  type ExamRanking,
} from '@/src/lib/exam-api';
import { colors, radius, spacing } from '@/src/theme';

type Tab = 'available' | 'upcoming' | 'attempted' | 'rankings';
type Phase = 'list' | 'take' | 'report' | 'review';

type TabItem = {
  key: Tab;
  label: string;
  icon: ComponentProps<typeof Ionicons>['name'];
};

const EXAM_TABS: TabItem[] = [
  { key: 'available', label: 'Available', icon: 'play-circle-outline' },
  { key: 'upcoming', label: 'Upcoming', icon: 'calendar-outline' },
  { key: 'attempted', label: 'Attempted', icon: 'checkmark-done-outline' },
  { key: 'rankings', label: 'Rankings', icon: 'trophy-outline' },
];

const EXAM_TYPE_COLORS: Record<string, string> = {
  mains: '#2563eb',
  advanced: '#7c3aed',
  weekend: '#d97706',
  practice: '#059669',
};

export function StudentExamsNative() {
  const cached = getCachedStudentExamsBootstrap();
  const [tab, setTab] = useState<Tab>('available');
  const [phase, setPhase] = useState<Phase>('list');
  const [loading, setLoading] = useState(!cached);
  const [exams, setExams] = useState<Exam[]>(() => cached?.exams ?? []);
  const [results, setResults] = useState<ExamResult[]>(() => cached?.results ?? []);
  const [rankings, setRankings] = useState<ExamRanking[]>(() => cached?.rankings ?? []);
  const [activeExam, setActiveExam] = useState<Exam | null>(null);
  const [review, setReview] = useState<{ result: ExamResult; questions: ExamQuestion[] } | null>(
    null,
  );
  const [reportData, setReportData] = useState<ExamAdvancedAnalytics | null>(null);
  const [reportMeta, setReportMeta] = useState<{
    examId: string;
    examTitle: string;
    result: ExamResult;
    ranking: ExamRanking | null;
  } | null>(null);
  const [reportLoading, setReportLoading] = useState(false);

  const load = useCallback(async (refresh = false) => {
    if (refresh) setLoading(true);
    else if (!getCachedStudentExamsBootstrap()) setLoading(true);
    try {
      const data = await fetchStudentExamsBootstrap(refresh ? { refresh: true } : undefined);
      setExams(data.exams);
      setResults(data.results);
      setRankings(data.rankings);
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to load exams');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const attemptsByExam = useMemo(() => {
    const m = new Map<string, number>();
    results.forEach((r) => {
      const id = String(r.examId);
      m.set(id, (m.get(id) || 0) + 1);
    });
    return m;
  }, [results]);

  const available = useMemo(
    () =>
      exams.filter((e) => {
        if (examWindowStatus(e) !== 'available') return false;
        return (attemptsByExam.get(e._id) || 0) < (e.maxAttempts || 1);
      }),
    [exams, attemptsByExam],
  );

  const upcoming = useMemo(() => exams.filter((e) => examWindowStatus(e) === 'upcoming'), [exams]);

  const startExam = async (exam: Exam) => {
    try {
      const full = await fetchStudentExam(exam._id);
      if (!full?.questions?.length) {
        Alert.alert('Not ready', 'Questions have not been uploaded yet.');
        return;
      }
      setActiveExam(full);
      setPhase('take');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Could not start exam');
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
      setPhase('report');
    } catch (err) {
      Alert.alert('Report unavailable', err instanceof Error ? err.message : 'Try again');
    } finally {
      setReportLoading(false);
    }
  };

  const onSubmitted = async (result: ExamResult & { questions?: ExamQuestion[] }) => {
    await load();
    await openReport(result.examId, result.examTitle, result);
  };

  const openReview = async (examId: string, resultId?: string) => {
    try {
      const data = await fetchExamReview(examId, resultId);
      if (!data) throw new Error('No review data');
      setReview(data);
      setPhase('review');
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Review unavailable');
    }
  };

  if (phase === 'take' && activeExam) {
    return <ExamTakeNative exam={activeExam} onSubmitted={onSubmitted} />;
  }

  if (reportLoading) {
    return <LoadingView label="Building your exam report…" />;
  }

  if (phase === 'report' && reportData && reportMeta) {
    return (
      <ExamDetailedReportNative
        examTitle={reportMeta.examTitle}
        result={reportMeta.result}
        analytics={reportData}
        ranking={reportMeta.ranking}
        onBack={() => {
          setPhase('list');
          setReportData(null);
          setReportMeta(null);
        }}
        onReview={() => void openReview(reportMeta.examId, reportMeta.result._id)}
      />
    );
  }

  if (phase === 'review' && review) {
    return (
      <ExamReviewNative
        result={review.result}
        questions={review.questions}
        examTitle={review.result.examTitle}
        onBack={() => setPhase('list')}
      />
    );
  }

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView
        stickyHeaderIndices={[1]}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listScroll}
      >
        <LinearGradient
          colors={['#4f46e5', '#7c3aed', '#c026d3']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.listHero}
        >
          <View style={styles.listHeroRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.listHeroTitle}>Online Exams</Text>
              <Text style={styles.listHeroSub}>Practice, compete, and track your performance</Text>
            </View>
            <Pressable
              onPress={() => void load()}
              hitSlop={12}
              style={styles.refreshBtn}
              disabled={loading || reportLoading}
            >
              {loading || reportLoading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Ionicons name="refresh" size={20} color="#fff" />
              )}
            </Pressable>
          </View>
        </LinearGradient>

        <View style={styles.tabPanel}>
          <View style={styles.tabRow}>
            {EXAM_TABS.slice(0, 2).map((item) => (
              <ExamTabButton key={item.key} item={item} active={tab === item.key} onPress={() => setTab(item.key)} />
            ))}
          </View>
          <View style={styles.tabRow}>
            {EXAM_TABS.slice(2).map((item) => (
              <ExamTabButton key={item.key} item={item} active={tab === item.key} onPress={() => setTab(item.key)} />
            ))}
          </View>
        </View>

        {loading ? (
          <LoadingView label="Loading exams…" />
        ) : (
          <View style={styles.content}>
            {tab === 'available' &&
              (available.length ? (
                available.map((e) => (
                  <ExamCard
                    key={e._id}
                    exam={e}
                    attempts={attemptsByExam.get(e._id) || 0}
                    onStart={() => void startExam(e)}
                  />
                ))
              ) : (
                <Empty message="No exams available for your class right now." icon="document-text-outline" />
              ))}

            {tab === 'upcoming' &&
              (upcoming.length ? (
                upcoming.map((e) => <ExamCard key={e._id} exam={e} upcoming />)
              ) : (
                <Empty message="No upcoming exams scheduled." icon="calendar-outline" />
              ))}

            {tab === 'attempted' &&
              (results.length ? (
                results.map((r) => (
                  <AttemptedResultCard
                    key={r._id}
                    result={r}
                    onOpenReport={() => void openReport(String(r.examId), r.examTitle, r)}
                    onOpenReview={() => void openReview(String(r.examId), r._id)}
                    reportLoading={reportLoading}
                  />
                ))
              ) : (
                <Empty message="You have not attempted any exams yet." icon="checkmark-done-outline" />
              ))}

            {tab === 'rankings' &&
              (rankings.length ? (
                rankings.map((r) => <RankingCard key={`${r.examId}-${r.completedAt}`} ranking={r} />)
              ) : (
                <Empty message="Complete an exam to see your class rankings." icon="trophy-outline" />
              ))}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function ExamTabButton({
  item,
  active,
  onPress,
}: {
  item: TabItem;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles.tabPill, active && styles.tabPillActive]}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <Ionicons name={item.icon} size={15} color={active ? '#fff' : '#64748b'} />
      <Text style={[styles.tabPillText, active && styles.tabPillTextActive]} numberOfLines={1}>
        {item.label}
      </Text>
    </Pressable>
  );
}

function AttemptedResultCard({
  result,
  onOpenReport,
  onOpenReview,
  reportLoading,
}: {
  result: ExamResult;
  onOpenReport: () => void;
  onOpenReview: () => void;
  reportLoading: boolean;
}) {
  const pct = Math.round(result.percentage);
  const pass = pct >= 40;
  return (
    <View style={styles.resultCard}>
      <View style={styles.resultCardTop}>
        <View style={[styles.scoreBubble, pass ? styles.scoreBubblePass : styles.scoreBubbleFail]}>
          <Text style={[styles.scoreBubbleText, pass ? styles.scoreTextPass : styles.scoreTextFail]}>{pct}%</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.cardTitle} numberOfLines={2}>
            {result.examTitle}
          </Text>
          <Text style={styles.cardMeta}>
            {result.obtainedMarks}/{result.totalMarks} marks · Attempt {result.attemptNumber ?? 1}
          </Text>
          <Text style={styles.cardMeta}>
            {result.correctAnswers} correct · {result.wrongAnswers} wrong · {result.unattempted} skipped
          </Text>
        </View>
      </View>
      <View style={styles.resultActions}>
        <Pressable
          style={[styles.resultActionPrimary, reportLoading && styles.btnDisabled]}
          disabled={reportLoading}
          onPress={onOpenReport}
        >
          <Ionicons name="stats-chart" size={14} color="#fff" />
          <Text style={styles.resultActionPrimaryText}>Full report</Text>
        </Pressable>
        <Pressable style={styles.resultActionOutline} onPress={onOpenReview}>
          <Ionicons name="eye-outline" size={14} color="#4338ca" />
          <Text style={styles.resultActionOutlineText}>Review</Text>
        </Pressable>
      </View>
    </View>
  );
}

function RankingCard({ ranking }: { ranking: ExamRanking }) {
  return (
    <View style={styles.rankingCard}>
      <View style={styles.rankingIconWrap}>
        <Ionicons name="trophy" size={22} color="#d97706" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={styles.cardTitle} numberOfLines={2}>
          {ranking.examTitle}
        </Text>
        <Text style={styles.cardMeta}>
          Rank #{ranking.rank} of {ranking.totalStudents} · {ranking.percentile}th percentile
        </Text>
      </View>
      <View style={styles.rankingPct}>
        <Text style={styles.rankingPctText}>{Math.round(ranking.percentage)}%</Text>
      </View>
    </View>
  );
}

function ExamCard({
  exam,
  attempts = 0,
  upcoming,
  onStart,
}: {
  exam: Exam;
  attempts?: number;
  upcoming?: boolean;
  onStart?: () => void;
}) {
  const qCount = exam.questions?.length || exam.totalQuestions || 0;
  const accent = EXAM_TYPE_COLORS[exam.examType] || '#4f46e5';

  return (
    <View style={styles.examCard}>
      <View style={[styles.examCardAccent, { backgroundColor: accent }]} />
      <View style={styles.examCardBody}>
        <View style={styles.examCardHeader}>
          <View style={[styles.typeBadge, { backgroundColor: `${accent}18` }]}>
            <Text style={[styles.typeBadgeText, { color: accent }]}>{exam.examType}</Text>
          </View>
          {!upcoming && attempts > 0 ? (
            <Text style={styles.attemptsBadge}>
              {attempts}/{exam.maxAttempts} attempts
            </Text>
          ) : null}
        </View>
        <Text style={styles.cardTitle}>{exam.title}</Text>
        {exam.description ? (
          <Text style={styles.cardDesc} numberOfLines={2}>
            {exam.description}
          </Text>
        ) : null}
        <View style={styles.metaRow}>
          <MetaChip icon="time-outline" label={`${exam.duration} min`} />
          <MetaChip icon="help-circle-outline" label={`${qCount} Qs`} />
          <MetaChip
            icon="calendar-outline"
            label={new Date(exam.startDate).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
          />
        </View>
        {!upcoming && onStart ? (
          <Pressable style={styles.startBtn} onPress={onStart}>
            <LinearGradient colors={['#4f46e5', '#7c3aed']} style={styles.startBtnGradient}>
              <Ionicons name="play" size={16} color="#fff" />
              <Text style={styles.startBtnText}>Start exam</Text>
            </LinearGradient>
          </Pressable>
        ) : upcoming ? (
          <View style={styles.upcomingBox}>
            <Ionicons name="time-outline" size={14} color="#b45309" />
            <Text style={styles.upcoming}>Opens {new Date(exam.startDate).toLocaleString()}</Text>
          </View>
        ) : null}
      </View>
    </View>
  );
}

function MetaChip({ icon, label }: { icon: ComponentProps<typeof Ionicons>['name']; label: string }) {
  return (
    <View style={styles.metaChip}>
      <Ionicons name={icon} size={13} color="#64748b" />
      <Text style={styles.metaChipText}>{label}</Text>
    </View>
  );
}

function Empty({ message, icon }: { message: string; icon: ComponentProps<typeof Ionicons>['name'] }) {
  return (
    <View style={styles.empty}>
      <View style={styles.emptyIconWrap}>
        <Ionicons name={icon} size={36} color="#94a3b8" />
      </View>
      <Text style={styles.emptyText}>{message}</Text>
    </View>
  );
}

function ExamTakeNative({
  exam,
  onSubmitted,
}: {
  exam: Exam;
  onSubmitted: (r: ExamResult & { questions?: ExamQuestion[] }) => void;
}) {
  const questions = exam.questions || [];
  const durationSec = Math.max(60, (exam.duration || 60) * 60);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [remaining, setRemaining] = useState(durationSec);
  const [submitting, setSubmitting] = useState(false);
  const startedAt = useRef(Date.now());
  const submittedRef = useRef(false);

  const current = questions[index];
  const qId = String(current?._id || '');

  const doSubmit = async () => {
    if (submitting || submittedRef.current) return;
    submittedRef.current = true;
    setSubmitting(true);
    try {
      const timeTaken = Math.floor((Date.now() - startedAt.current) / 1000);
      const result = await submitExamResult({
        examId: exam._id,
        examTitle: exam.title,
        timeTaken,
        answers,
      });
      onSubmitted(result);
    } catch (err) {
      submittedRef.current = false;
      Alert.alert('Submit failed', err instanceof Error ? err.message : 'Try again');
      setSubmitting(false);
    }
  };

  useEffect(() => {
    if (remaining <= 0) {
      void doSubmit();
      return;
    }
    const t = setInterval(() => setRemaining((r) => r - 1), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining]);

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  const answeredCount = questions.filter((q) => {
    const a = answers[String(q._id)];
    return a !== undefined && a !== '' && !(Array.isArray(a) && a.length === 0);
  }).length;

  const promptSubmit = () => {
    Alert.alert(
      'Submit exam?',
      `You answered ${answeredCount} of ${questions.length} questions. Unanswered questions will be marked as not attempted.`,
      [
        { text: 'Continue', style: 'cancel' },
        { text: 'Submit', style: 'default', onPress: () => void doSubmit() },
      ],
    );
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'bottom']}>
      <View style={styles.takeHeader}>
        <View>
          <Text style={styles.takeTitle} numberOfLines={1}>
            {exam.title}
          </Text>
          <Text style={styles.qProgress}>
            Q {index + 1}/{questions.length} · {answeredCount} answered
          </Text>
        </View>
        <Text style={[styles.timer, remaining < 300 && styles.timerUrgent]}>
          {mm}:{ss}
        </Text>
        <Pressable style={styles.submitHeaderBtn} disabled={submitting} onPress={promptSubmit}>
          {submitting ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <Text style={styles.submitHeaderText}>Submit</Text>
          )}
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.pad}>
        <Text style={styles.qText}>{current?.questionText}</Text>
        {current?.questionType === 'integer' ? (
          <TextInput
            style={styles.input}
            keyboardType="numeric"
            placeholder="Your answer"
            value={String(answers[qId] ?? '')}
            onChangeText={(t) => setAnswers((a) => ({ ...a, [qId]: t }))}
          />
        ) : (
          (current?.options || []).map((opt, i) => {
            const text = opt.text || '';
            const selected =
              current?.questionType === 'multiple'
                ? Array.isArray(answers[qId]) && (answers[qId] as string[]).includes(text)
                : answers[qId] === text;
            return (
              <Pressable
                key={i}
                style={[styles.option, selected && styles.optionSelected]}
                onPress={() => {
                  if (current?.questionType === 'multiple') {
                    setAnswers((a) => {
                      const prev = Array.isArray(a[qId]) ? (a[qId] as string[]) : [];
                      const set = new Set(prev);
                      if (set.has(text)) set.delete(text);
                      else set.add(text);
                      return { ...a, [qId]: [...set] };
                    });
                  } else {
                    setAnswers((a) => ({ ...a, [qId]: text }));
                  }
                }}
              >
                <Text style={styles.optionText}>{text}</Text>
              </Pressable>
            );
          })
        )}
      </ScrollView>
      <View style={styles.takeFooter}>
        <Pressable
          style={styles.outlineBtn}
          disabled={index === 0}
          onPress={() => setIndex((i) => Math.max(0, i - 1))}
        >
          <Text style={styles.outlineBtnText}>Previous</Text>
        </Pressable>
        {index < questions.length - 1 ? (
          <Pressable style={styles.primaryBtn} onPress={() => setIndex((i) => i + 1)}>
            <Text style={styles.primaryBtnText}>Next</Text>
          </Pressable>
        ) : (
          <Pressable style={styles.primaryBtn} disabled={submitting} onPress={promptSubmit}>
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.primaryBtnText}>Submit exam</Text>
            )}
          </Pressable>
        )}
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#f1f5f9' },
  listScroll: { paddingBottom: spacing['8'] },
  listHero: {
    marginHorizontal: spacing['4'],
    marginTop: spacing['3'],
    marginBottom: spacing['3'],
    borderRadius: radius.xl,
    padding: spacing['4'],
    shadowColor: '#4f46e5',
    shadowOpacity: 0.2,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  listHeroRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  listHeroTitle: { fontSize: 22, fontWeight: '800', color: '#fff' },
  listHeroSub: { marginTop: 4, fontSize: 13, color: 'rgba(255,255,255,0.88)', lineHeight: 18 },
  refreshBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.18)',
  },
  tabPanel: {
    paddingHorizontal: spacing['4'],
    paddingBottom: spacing['3'],
    gap: 8,
    backgroundColor: '#f1f5f9',
  },
  tabRow: { flexDirection: 'row', gap: 8 },
  tabPill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingVertical: 11,
    paddingHorizontal: 6,
    borderRadius: radius.lg,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#e2e8f0',
  },
  tabPillActive: {
    backgroundColor: '#4f46e5',
    borderColor: '#4f46e5',
    shadowColor: '#4f46e5',
    shadowOpacity: 0.28,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
  },
  tabPillText: { fontSize: 11, fontWeight: '700', color: '#64748b' },
  tabPillTextActive: { color: '#fff' },
  content: { paddingHorizontal: spacing['4'], gap: spacing['3'] },
  resultsHero: {
    padding: spacing['5'],
    alignItems: 'center',
  },
  resultsHeroTitle: { color: '#fff', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  resultsHeroMeta: { color: 'rgba(255,255,255,0.9)', textAlign: 'center', marginTop: 4 },
  analysisBtn: { backgroundColor: '#4f46e5' },
  analysisCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    padding: spacing['4'],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  analysisScoreBubble: {
    width: 52,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  analysisScoreText: { color: '#fff', fontWeight: '900', fontSize: 14 },
  chevronWrap: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#eef2ff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  examCard: {
    flexDirection: 'row',
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e2e8f0',
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  examCardAccent: { width: 5 },
  examCardBody: { flex: 1, padding: spacing['4'], gap: 8 },
  examCardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  typeBadge: { borderRadius: 999, paddingHorizontal: 10, paddingVertical: 4 },
  typeBadgeText: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase' },
  attemptsBadge: { fontSize: 11, fontWeight: '600', color: colors.textMuted },
  cardDesc: { fontSize: 13, color: colors.textSecondary, lineHeight: 18 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#f8fafc',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaChipText: { fontSize: 11, fontWeight: '600', color: '#64748b' },
  startBtn: { marginTop: 4, borderRadius: radius.md, overflow: 'hidden' },
  startBtnGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
  },
  startBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  upcomingBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fffbeb',
    borderRadius: radius.md,
    padding: 10,
    marginTop: 4,
  },
  resultCard: {
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    padding: spacing['4'],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e2e8f0',
    gap: 12,
    shadowColor: '#000',
    shadowOpacity: 0.04,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  resultCardTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  scoreBubble: {
    width: 56,
    height: 56,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scoreBubblePass: { backgroundColor: '#ecfdf5' },
  scoreBubbleFail: { backgroundColor: '#fef2f2' },
  scoreBubbleText: { fontSize: 16, fontWeight: '900' },
  scoreTextPass: { color: '#047857' },
  scoreTextFail: { color: '#b91c1c' },
  resultActions: { flexDirection: 'row', gap: 8 },
  resultActionPrimary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#4f46e5',
    borderRadius: radius.md,
    paddingVertical: 11,
  },
  resultActionPrimaryText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  resultActionOutline: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: '#eef2ff',
    borderRadius: radius.md,
    paddingVertical: 11,
  },
  resultActionOutlineText: { color: '#4338ca', fontWeight: '800', fontSize: 13 },
  btnDisabled: { opacity: 0.55 },
  rankingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    padding: spacing['4'],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e2e8f0',
  },
  rankingIconWrap: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#fef3c7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  rankingPct: {
    backgroundColor: '#f1f5f9',
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  rankingPctText: { fontWeight: '900', color: colors.navy, fontSize: 14 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing['4'],
    paddingVertical: spacing['3'],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  headerTitle: { fontSize: 17, fontWeight: '800', color: colors.navy },
  takeTitle: { fontSize: 14, fontWeight: '800', color: colors.navy, maxWidth: 140 },
  submitHeaderBtn: {
    backgroundColor: colors.emerald,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
    minWidth: 72,
    alignItems: 'center',
  },
  submitHeaderText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  timerUrgent: { color: '#dc2626' },
  analysisHero: {
    borderRadius: radius.xl,
    padding: spacing['4'],
    marginBottom: spacing['3'],
  },
  analysisHeroTitle: { color: '#fff', fontSize: 18, fontWeight: '800' },
  analysisHeroScore: { color: '#fff', fontSize: 40, fontWeight: '900', marginTop: 8 },
  analysisHeroSub: { color: 'rgba(255,255,255,0.9)', marginTop: 8, lineHeight: 20 },
  sectionCard: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing['4'],
    marginBottom: spacing['3'],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 8,
  },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: colors.navy, marginBottom: 4 },
  subjectRow: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  subjectName: { fontSize: 14, fontWeight: '600', color: colors.text, textTransform: 'capitalize' },
  subjectStat: { fontSize: 14, fontWeight: '800', color: '#4338ca' },
  chapterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
  chapterTitle: { fontSize: 14, fontWeight: '700', color: colors.text },
  chapterSub: { fontSize: 12, color: colors.textMuted, textTransform: 'capitalize' },
  chapterPct: { fontWeight: '800', color: colors.navy },
  insightCard: {
    backgroundColor: '#ecfdf5',
    borderRadius: radius.md,
    padding: 12,
    marginBottom: 8,
  },
  insightText: { color: '#065f46', lineHeight: 20, fontSize: 13 },
  takeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    padding: spacing['4'],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  tab: {
    flex: 1,
    minWidth: 0,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderRadius: radius.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabActive: {
    backgroundColor: colors.surface,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 1 },
    elevation: 2,
  },
  tabText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.textSecondary,
    textAlign: 'center',
  },
  tabTextActive: { color: colors.navy },
  pad: { padding: spacing['4'], paddingBottom: spacing['8'], gap: spacing['3'] },
  title: { fontSize: 22, fontWeight: '800', color: colors.navy, textAlign: 'center' },
  score: { fontSize: 48, fontWeight: '900', color: colors.emerald, textAlign: 'center', marginVertical: 8 },
  meta: { textAlign: 'center', color: colors.textSecondary, marginBottom: 16 },
  card: {
    backgroundColor: colors.surface,
    borderRadius: radius.lg,
    padding: spacing['4'],
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    gap: 6,
  },
  badge: {
    alignSelf: 'flex-start',
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    color: colors.emerald,
  },
  cardTitle: { fontSize: 16, fontWeight: '800', color: colors.text },
  cardMeta: { fontSize: 13, color: colors.textSecondary },
  reportLink: { fontSize: 12, fontWeight: '700', color: '#4338ca', marginTop: 4 },
  upcoming: { fontSize: 12, color: '#b45309', fontWeight: '600' },
  primaryBtn: {
    backgroundColor: colors.navy,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  outlineBtn: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    flex: 1,
  },
  outlineBtnText: { color: colors.navy, fontWeight: '700' },
  empty: {
    alignItems: 'center',
    paddingVertical: 56,
    paddingHorizontal: 24,
    gap: 12,
    backgroundColor: '#fff',
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#e2e8f0',
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#f8fafc',
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: { color: colors.textMuted, textAlign: 'center', fontSize: 14, lineHeight: 20 },
  timer: { fontWeight: '900', fontSize: 16, color: colors.navy },
  qProgress: { fontWeight: '600', fontSize: 12, color: colors.textSecondary, marginTop: 2 },
  qText: { fontSize: 16, fontWeight: '600', color: colors.text, lineHeight: 24 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 12,
    fontSize: 16,
    backgroundColor: colors.surface,
  },
  option: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.md,
    padding: 14,
    backgroundColor: colors.surface,
  },
  optionSelected: { borderColor: colors.emerald, backgroundColor: '#ecfdf5' },
  optionText: { fontSize: 15, color: colors.text },
  takeFooter: {
    flexDirection: 'row',
    gap: 12,
    padding: spacing['4'],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.border,
  },
});
