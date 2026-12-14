import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  Image,
  Linking,
  Modal,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { LoadingView } from '@/src/components/LoadingView';
import { ExamDetailedReportNative } from '@/src/components/student/ExamDetailedReportNative';
import { ExamReviewNative } from '@/src/components/student/ExamReviewNative';
import {
  examWindowStatus,
  fetchExamAdvancedAnalytics,
  fetchExamRanking,
  fetchExamDraft,
  fetchExamReview,
  fetchStudentExam,
  saveExamDraft,
  fetchStudentExamsBootstrap,
  getCachedStudentExamsBootstrap,
  submitExamResult,
  type Exam,
  type ExamAdvancedAnalytics,
  type ExamQuestion,
  type ExamResult,
  type ExamRanking,
} from '@/src/lib/exam-api';
import { radius, spacing } from '@/src/theme';
import { setExamTaking } from '@/src/lib/exam-taking';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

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
  const { colors: c } = useAppAppearance();
  const cached = getCachedStudentExamsBootstrap();
  const [tab, setTab] = useState<Tab>('available');
  const [programme, setProgramme] = useState('all');
  const [phase, setPhase] = useState<Phase>('list');
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const primed = useRef(Boolean(cached));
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

  // On failure the last loaded lists stay; empty tabs show the error instead of "No exams" (HUI-078).
  const [loadError, setLoadError] = useState('');
  const load = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent && !primed.current) setLoading(true);
    if (opts?.silent && primed.current) setRefreshing(true);
    try {
      const data = await fetchStudentExamsBootstrap({ refresh: true });
      primed.current = true;
      setExams(data.exams);
      setResults(data.results);
      setRankings(data.rankings);
      setLoadError('');
    } catch (err) {
      setLoadError(loadErrorMessage(err, 'exams'));
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load({ silent: primed.current });
    }, [load]),
  );

  useEffect(() => {
    setExamTaking(phase === 'take');
    return () => setExamTaking(false);
  }, [phase]);

  const attemptsByExam = useMemo(() => {
    const m = new Map<string, number>();
    results.forEach((r) => {
      const id = String(r.examId);
      m.set(id, (m.get(id) || 0) + 1);
    });
    return m;
  }, [results]);

  const programmes = useMemo(() => {
    const codes = new Set<string>();
    exams.forEach((exam) => {
      if (exam.productCode) codes.add(exam.productCode);
    });
    return [...codes];
  }, [exams]);

  const available = useMemo(
    () =>
      exams.filter((e) => {
        if (programme !== 'all' && e.productCode !== programme) return false;
        if (examWindowStatus(e) !== 'available') return false;
        return (attemptsByExam.get(e._id) || 0) < (e.maxAttempts || 1);
      }),
    [exams, attemptsByExam, programme],
  );

  const upcoming = useMemo(
    () => exams.filter((e) => (programme === 'all' || e.productCode === programme) && examWindowStatus(e) === 'upcoming'),
    [exams, programme],
  );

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
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      <ScrollView
        stickyHeaderIndices={[1]}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listScroll}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={() => void load({ silent: true })} />
        }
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
              onPress={() => void load({ silent: true })}
              hitSlop={12}
              style={styles.refreshBtn}
              disabled={loading || refreshing || reportLoading}
            >
              {loading || refreshing || reportLoading ? (
                <ActivityIndicator color="#fff" size="small" />
              ) : (
                <Ionicons name="refresh" size={20} color="#fff" />
              )}
            </Pressable>
          </View>
        </LinearGradient>

        <View style={[styles.tabPanel, { backgroundColor: c.bg }]}>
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

        {programmes.length > 0 ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.programmeRow}>
            {['all', ...programmes].map((code) => (
              <Pressable
                key={code}
                onPress={() => setProgramme(code)}
                style={[styles.programmeChip, programme === code && styles.programmeChipOn]}
              >
                <Text style={[styles.programmeChipText, programme === code && styles.programmeChipTextOn]}>
                  {code === 'all' ? 'All programmes' : code}
                </Text>
              </Pressable>
            ))}
          </ScrollView>
        ) : null}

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
              ) : loadError ? (
                <LoadErrorView message={loadError} onRetry={() => void load()} />
              ) : (
                <Empty message="No exams available for your class right now." icon="document-text-outline" />
              ))}

            {tab === 'upcoming' &&
              (upcoming.length ? (
                upcoming.map((e) => <ExamCard key={e._id} exam={e} upcoming />)
              ) : loadError ? (
                <LoadErrorView message={loadError} onRetry={() => void load()} />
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
              ) : loadError ? (
                <LoadErrorView message={loadError} onRetry={() => void load()} />
              ) : (
                <Empty message="You have not attempted any exams yet." icon="checkmark-done-outline" />
              ))}

            {tab === 'rankings' &&
              (rankings.length ? (
                rankings.map((r) => <RankingCard key={`${r.examId}-${r.completedAt}`} ranking={r} />)
              ) : loadError ? (
                <LoadErrorView message={loadError} onRetry={() => void load()} />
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
  const { colors: c } = useAppAppearance();
  return (
    <Pressable
      style={[
        styles.tabPill,
        { backgroundColor: c.surface, borderColor: c.border },
        active && styles.tabPillActive,
      ]}
      onPress={onPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: active }}
    >
      <Ionicons name={item.icon} size={15} color={active ? '#fff' : c.textMuted} />
      <Text
        style={[styles.tabPillText, { color: c.textMuted }, active && styles.tabPillTextActive]}
        numberOfLines={1}
      >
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
  const { colors: c, isDark } = useAppAppearance();
  const pct = Math.round(result.percentage);
  const pass = pct >= 40;
  return (
    <View style={[styles.resultCard, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.resultCardTop}>
        <View style={[styles.scoreBubble, pass ? styles.scoreBubblePass : styles.scoreBubbleFail]}>
          <Text style={[styles.scoreBubbleText, pass ? styles.scoreTextPass : styles.scoreTextFail]}>{pct}%</Text>
        </View>
        <View style={{ flex: 1 }}>
          <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={2}>
            {result.examTitle}
          </Text>
          <Text style={[styles.cardMeta, { color: c.textSecondary }]}>
            {result.obtainedMarks}/{result.totalMarks} marks · Attempt {result.attemptNumber ?? 1}
          </Text>
          <Text style={[styles.cardMeta, { color: c.textSecondary }]}>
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
        <Pressable
          style={[
            styles.resultActionOutline,
            { backgroundColor: isDark ? c.accentMuted : '#eef2ff' },
          ]}
          onPress={onOpenReview}
        >
          <Ionicons name="eye-outline" size={14} color={isDark ? c.primary : '#4338ca'} />
          <Text style={[styles.resultActionOutlineText, { color: isDark ? c.primary : '#4338ca' }]}>
            Review
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

function RankingCard({ ranking }: { ranking: ExamRanking }) {
  const { colors: c } = useAppAppearance();
  return (
    <View style={[styles.rankingCard, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.rankingIconWrap}>
        <Ionicons name="trophy" size={22} color="#d97706" />
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[styles.cardTitle, { color: c.text }]} numberOfLines={2}>
          {ranking.examTitle}
        </Text>
        <Text style={[styles.cardMeta, { color: c.textSecondary }]}>
          Rank #{ranking.rank} of {ranking.totalStudents} · {ranking.percentile}th percentile
        </Text>
      </View>
      <View style={[styles.rankingPct, { backgroundColor: c.chipBg }]}>
        <Text style={[styles.rankingPctText, { color: c.primary }]}>{Math.round(ranking.percentage)}%</Text>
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
  const { colors: c } = useAppAppearance();
  const qCount = exam.questions?.length || exam.totalQuestions || 0;
  const accent = EXAM_TYPE_COLORS[exam.examType] || '#4f46e5';

  return (
    <View style={[styles.examCard, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={[styles.examCardAccent, { backgroundColor: accent }]} />
      <View style={styles.examCardBody}>
        <View style={styles.examCardHeader}>
          <View style={[styles.typeBadge, { backgroundColor: `${accent}18` }]}>
            <Text style={[styles.typeBadgeText, { color: accent }]}>{exam.examType}</Text>
          </View>
          {!upcoming && attempts > 0 ? (
            <Text style={[styles.attemptsBadge, { color: c.textMuted }]}>
              {attempts}/{exam.maxAttempts} attempts
            </Text>
          ) : null}
        </View>
        <Text style={[styles.cardTitle, { color: c.text }]}>{exam.title}</Text>
        {exam.description ? (
          <Text style={[styles.cardDesc, { color: c.textSecondary }]} numberOfLines={2}>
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
  const { colors: c } = useAppAppearance();
  return (
    <View style={[styles.metaChip, { backgroundColor: c.chipBg }]}>
      <Ionicons name={icon} size={13} color={c.textMuted} />
      <Text style={[styles.metaChipText, { color: c.textMuted }]}>{label}</Text>
    </View>
  );
}

function Empty({ message, icon }: { message: string; icon: ComponentProps<typeof Ionicons>['name'] }) {
  const { colors: c } = useAppAppearance();
  return (
    <View style={[styles.empty, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={[styles.emptyIconWrap, { backgroundColor: c.chipBg }]}>
        <Ionicons name={icon} size={36} color={c.textMuted} />
      </View>
      <Text style={[styles.emptyText, { color: c.textMuted }]}>{message}</Text>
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
  const { colors: c, isDark } = useAppAppearance();
  const questions = exam.questions || [];
  const durationSec = Math.max(60, (exam.duration || 60) * 60);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string | string[]>>({});
  const [remaining, setRemaining] = useState(durationSec);
  const [submitting, setSubmitting] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [clockReady, setClockReady] = useState(false);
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
    let cancelled = false;
    void (async () => {
      const draft = await fetchExamDraft(exam._id).catch(() => null);
      if (cancelled) return;
      if (draft?.answers) setAnswers(draft.answers);
      if (draft?.startedAt) {
        startedAt.current = new Date(draft.startedAt).getTime();
        setRemaining(Math.max(0, Number(draft.remainingSeconds) || 0));
      }
      setClockReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, [exam._id]);

  useEffect(() => {
    if (!clockReady) return;
    const timer = setTimeout(() => {
      void saveExamDraft({ examId: exam._id, answers }).catch(() => {});
    }, 1500);
    return () => clearTimeout(timer);
  }, [answers, clockReady, exam._id]);

  useEffect(() => {
    if (!clockReady) return;
    if (remaining <= 0) {
      void doSubmit();
      return;
    }
    const t = setInterval(() => setRemaining((r) => r - 1), 1000);
    return () => clearInterval(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [remaining, clockReady]);

  const mm = String(Math.floor(remaining / 60)).padStart(2, '0');
  const ss = String(remaining % 60).padStart(2, '0');

  const answeredCount = questions.filter((q) => {
    const a = answers[String(q._id)];
    return a !== undefined && a !== '' && !(Array.isArray(a) && a.length === 0);
  }).length;

  const promptSubmit = () => {
    if (submitting || submittedRef.current) return;
    setConfirmOpen(true);
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top', 'bottom']}>
      <View style={[styles.takeHeader, { borderBottomColor: c.border }]}>
        <View>
          <Text style={[styles.takeTitle, { color: c.primary }]} numberOfLines={1}>
            {exam.title}
          </Text>
          <Text style={[styles.qProgress, { color: c.textSecondary }]}>
            Q {index + 1}/{questions.length} · {answeredCount} answered
          </Text>
        </View>
        <Text style={[styles.timer, { color: c.primary }, remaining < 300 && styles.timerUrgent]}>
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
      <View style={[styles.takeNav, { borderBottomColor: c.border, backgroundColor: c.surface }]}>
        <Pressable
          style={[styles.outlineBtn, { borderColor: c.border, marginTop: 0 }, index === 0 && styles.btnDisabled]}
          disabled={index === 0}
          onPress={() => setIndex((i) => Math.max(0, i - 1))}
        >
          <Text style={[styles.outlineBtnText, { color: index === 0 ? c.textMuted : c.primary }]}>Previous</Text>
        </Pressable>
        <Pressable
          style={[
            styles.primaryBtn,
            { backgroundColor: c.primary, marginTop: 0 },
            index >= questions.length - 1 && styles.btnDisabled,
          ]}
          disabled={index >= questions.length - 1}
          onPress={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
        >
          <Text style={styles.primaryBtnText}>Next</Text>
        </Pressable>
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.pad}>
        {exam.paperUrl ? (
          <Pressable onPress={() => void Linking.openURL(exam.paperUrl || '')}>
            <Text style={{ color: c.primary, fontWeight: '700', marginBottom: 8 }}>Open the question paper</Text>
          </Pressable>
        ) : null}
        <Text style={[styles.qProgress, { color: c.textMuted }]}>QUESTION</Text>
        <Text style={[styles.qText, { color: c.text }]}>{current?.questionText}</Text>
        {(current?.questionImages?.length ? current.questionImages : current?.questionImage ? [current.questionImage] : []).length > 0 ? (
          <Text style={[styles.qProgress, { color: c.textMuted }]}>
            {(current?.questionImages?.length || 0) > 1 ? 'DIAGRAMS' : 'DIAGRAM'}
          </Text>
        ) : null}
        {(current?.questionImages?.length ? current.questionImages : current?.questionImage ? [current.questionImage] : []).map((src) => (
          <Image key={src} source={{ uri: src }} style={{ width: '100%', height: 180, marginBottom: 12 }} resizeMode="contain" />
        ))}
        <Text style={[styles.qProgress, { color: c.textMuted }]}>
          {current?.questionType === 'fill_blank'
            ? 'FILL IN THE BLANK'
            : current?.questionType === 'multiple'
              ? 'OPTIONS · SELECT EVERY CORRECT ANSWER'
              : current?.questionType === 'mcq'
                ? 'OPTIONS · CHOOSE ONE'
                : current?.questionType === 'descriptive'
                  ? 'WRITE YOUR ANSWER'
                  : 'YOUR ANSWER'}
        </Text>
        {current?.questionType === 'integer' || current?.questionType === 'fill_blank' || current?.questionType === 'descriptive' ? (
          <TextInput
            style={[
              styles.input,
              {
                backgroundColor: c.inputBg,
                borderColor: c.inputBorder,
                color: c.text,
              },
            ]}
            keyboardType={current?.questionType === 'integer' ? 'numeric' : 'default'}
            multiline={current?.questionType === 'descriptive'}
            placeholder={current?.questionType === 'fill_blank' ? 'Fill in the blank' : current?.questionType === 'descriptive' ? 'Write your answer' : 'Your answer'}
            placeholderTextColor={c.textMuted}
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
                style={[
                  styles.option,
                  { backgroundColor: c.surface, borderColor: c.border },
                  selected && {
                    borderColor: '#059669',
                    backgroundColor: isDark ? c.accentMuted : '#ecfdf5',
                  },
                ]}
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
                <View style={{ flex: 1 }}>
                  {text ? <Text style={[styles.optionText, { color: c.text }]}>{text}</Text> : null}
                  {opt.image ? (
                    <Image source={{ uri: opt.image }} style={{ width: '100%', height: 140, marginTop: 8 }} resizeMode="contain" />
                  ) : null}
                </View>
              </Pressable>
            );
          })
        )}
      </ScrollView>
      <Modal visible={confirmOpen} transparent animationType="fade" onRequestClose={() => setConfirmOpen(false)}>
        <View style={styles.confirmBackdrop}>
          <View style={[styles.confirmCard, { backgroundColor: c.surface }]}>
            <Text style={[styles.confirmTitle, { color: c.text }]}>Submit exam?</Text>
            <Text style={[styles.confirmBody, { color: c.textSecondary }]}>
              You answered {answeredCount} of {questions.length} questions. Unanswered questions will be marked as not attempted. You can go back and change any answer before you confirm.
            </Text>
            <View style={styles.confirmActions}>
              <Pressable style={[styles.outlineBtn, { borderColor: c.border, marginTop: 0 }]} onPress={() => setConfirmOpen(false)}>
                <Text style={[styles.outlineBtnText, { color: c.primary }]}>Continue</Text>
              </Pressable>
              <Pressable
                style={[styles.primaryBtn, { backgroundColor: '#059669', marginTop: 0 }]}
                disabled={submitting}
                onPress={() => {
                  setConfirmOpen(false);
                  void doSubmit();
                }}
              >
                {submitting ? <ActivityIndicator color="#fff" /> : <Text style={styles.primaryBtnText}>Submit</Text>}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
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
  programmeRow: { paddingHorizontal: spacing['4'], gap: 8, paddingBottom: spacing['2'] },
  programmeChip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: '#c7d2fe',
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#fff',
  },
  programmeChipOn: { backgroundColor: '#4f46e5', borderColor: '#4f46e5' },
  programmeChipText: { fontSize: 12, fontWeight: '700', color: '#4338ca' },
  programmeChipTextOn: { color: '#fff' },
  tabPanel: {
    paddingHorizontal: spacing['4'],
    paddingBottom: spacing['3'],
    gap: 8,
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
    borderWidth: 1,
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
  tabPillText: { fontSize: 11, fontWeight: '700' },
  tabPillTextActive: { color: '#fff' },
  content: { paddingHorizontal: spacing['4'], gap: spacing['3'] },
  examCard: {
    flexDirection: 'row',
    borderRadius: radius.xl,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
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
  attemptsBadge: { fontSize: 11, fontWeight: '600' },
  cardDesc: { fontSize: 13, lineHeight: 18 },
  metaRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  metaChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  metaChipText: { fontSize: 11, fontWeight: '600' },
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
    borderRadius: radius.xl,
    padding: spacing['4'],
    borderWidth: StyleSheet.hairlineWidth,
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
    borderRadius: radius.md,
    paddingVertical: 11,
  },
  resultActionOutlineText: { fontWeight: '800', fontSize: 13 },
  btnDisabled: { opacity: 0.55 },
  rankingCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderRadius: radius.xl,
    padding: spacing['4'],
    borderWidth: StyleSheet.hairlineWidth,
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
    borderRadius: radius.md,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  rankingPctText: { fontWeight: '900', fontSize: 14 },
  takeTitle: { fontSize: 14, fontWeight: '800', maxWidth: 140 },
  submitHeaderBtn: {
    backgroundColor: '#059669',
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: radius.md,
    minWidth: 72,
    alignItems: 'center',
  },
  submitHeaderText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  timerUrgent: { color: '#dc2626' },
  takeHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
    padding: spacing['4'],
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  takeNav: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: spacing['4'],
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  pad: { padding: spacing['4'], paddingBottom: spacing['8'], gap: spacing['3'] },
  cardTitle: { fontSize: 16, fontWeight: '800' },
  cardMeta: { fontSize: 13 },
  upcoming: { fontSize: 12, color: '#b45309', fontWeight: '600' },
  primaryBtn: {
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 8,
    flex: 1,
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  outlineBtn: {
    borderWidth: 1,
    borderRadius: radius.md,
    paddingVertical: 12,
    alignItems: 'center',
    flex: 1,
  },
  outlineBtnText: { fontWeight: '700' },
  empty: {
    alignItems: 'center',
    paddingVertical: 56,
    paddingHorizontal: 24,
    gap: 12,
    borderRadius: radius.xl,
    borderWidth: StyleSheet.hairlineWidth,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: { textAlign: 'center', fontSize: 14, lineHeight: 20 },
  timer: { fontWeight: '900', fontSize: 16 },
  qProgress: { fontWeight: '600', fontSize: 12, marginTop: 2 },
  qText: { fontSize: 16, fontWeight: '600', lineHeight: 24 },
  input: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 12,
    fontSize: 16,
  },
  option: {
    borderWidth: 1,
    borderRadius: radius.md,
    padding: 14,
  },
  optionText: { fontSize: 15 },
  confirmBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: radius.xl,
    padding: 20,
    gap: 12,
  },
  confirmTitle: { fontSize: 18, fontWeight: '800' },
  confirmBody: { fontSize: 14, lineHeight: 20 },
  confirmActions: { flexDirection: 'row', gap: 12 },
});
