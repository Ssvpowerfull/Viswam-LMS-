import { useCallback, useEffect, useRef, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import Svg, { Circle } from 'react-native-svg';
import { LoadingView } from '@/src/components/LoadingView';
import { fetchTodayDailyDose, type DailyDoseEntry } from '@/src/lib/daily-dose-api';
import { DailyDoseCountdown } from '@/src/components/daily-dose/DailyDoseCountdown';
import { colors, radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

type Role = 'student' | 'teacher' | 'admin';
type QPhase = 'idle' | 'thinking' | 'revealed';

const TIMER_SIZE = 160;
const TIMER_STROKE = 8;

function hubHref(role: Role) {
  if (role === 'teacher') return '/teacher/daily-dose';
  if (role === 'admin') return '/admin/daily-dose';
  return '/student/daily-dose';
}

function ThinkTimerRing({
  progress,
  secondsLeft,
  innerBg,
}: {
  progress: number;
  secondsLeft: number;
  innerBg: string;
}) {
  const r = (TIMER_SIZE - TIMER_STROKE) / 2;
  const circumference = 2 * Math.PI * r;
  const strokeDashoffset = circumference * (1 - Math.min(1, Math.max(0, progress)));

  return (
    <View style={styles.timerWrap}>
      <Svg width={TIMER_SIZE} height={TIMER_SIZE}>
        <Circle
          cx={TIMER_SIZE / 2}
          cy={TIMER_SIZE / 2}
          r={r}
          stroke="rgba(16,185,129,0.12)"
          strokeWidth={TIMER_STROKE}
          fill="none"
        />
        <Circle
          cx={TIMER_SIZE / 2}
          cy={TIMER_SIZE / 2}
          r={r}
          stroke={colors.emerald}
          strokeWidth={TIMER_STROKE}
          fill="none"
          strokeDasharray={`${circumference} ${circumference}`}
          strokeDashoffset={strokeDashoffset}
          strokeLinecap="round"
          rotation="-90"
          origin={`${TIMER_SIZE / 2}, ${TIMER_SIZE / 2}`}
        />
      </Svg>
      <View style={[styles.timerInner, { backgroundColor: innerBg }]}>
        <Text style={styles.timerNum}>{secondsLeft}</Text>
      </View>
    </View>
  );
}

export function QuestionOfTheDayScreen({ role }: { role: Role }) {
  const router = useRouter();
  const { colors: theme } = useAppAppearance();
  const [loading, setLoading] = useState(true);
  const [question, setQuestion] = useState<DailyDoseEntry | null>(null);
  const [secondsUntilNext, setSecondsUntilNext] = useState(0);
  const [phase, setPhase] = useState<QPhase>('idle');
  const [left, setLeft] = useState(30);
  const [revealedAnswer, setRevealedAnswer] = useState('');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const thinkSeconds = question?.thinkSeconds ?? 30;

  const clearTimer = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    const data = await fetchTodayDailyDose({ type: 'question' });
    const q = data?.question ?? null;
    setQuestion(q);
    setSecondsUntilNext(data?.secondsUntilNext ?? q?.secondsUntilNext ?? 0);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 60_000);
    return () => clearInterval(id);
  }, [load]);

  useEffect(() => {
    setLeft(thinkSeconds);
    setPhase('idle');
    setRevealedAnswer('');
    clearTimer();
  }, [question?.id, thinkSeconds]);

  useEffect(() => () => clearTimer(), []);

  const start = () => {
    clearTimer();
    setPhase('thinking');
    setLeft(thinkSeconds);
    timerRef.current = setInterval(() => {
      setLeft((prev) => {
        if (prev <= 1) {
          clearTimer();
          setPhase('revealed');
          void fetchTodayDailyDose({ type: 'question', revealAnswer: true }).then((data) => {
            setRevealedAnswer(data?.question?.answer || '');
          });
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const reset = () => {
    clearTimer();
    setPhase('idle');
    setLeft(thinkSeconds);
    setRevealedAnswer('');
  };

  const progress = thinkSeconds > 0 ? (thinkSeconds - left) / thinkSeconds : 1;

  if (loading) return <LoadingView label="Loading Question of the Day…" icon="bulb-outline" />;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.bg }]} edges={['top']}>
      <View
        pointerEvents="none"
        style={[styles.glow, { backgroundColor: 'rgba(16,185,129,0.14)' }]}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable style={styles.back} onPress={() => router.replace(hubHref(role) as '/student/daily-dose')}>
          <Ionicons name="arrow-back" size={18} color={theme.textMuted} />
          <Text style={[styles.backText, { color: theme.textMuted }]}>Back to Daily Dose</Text>
        </Pressable>

        <DailyDoseCountdown secondsUntilNext={secondsUntilNext} />

        {!question?.question ? (
          <View style={[styles.empty, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <Ionicons name="sparkles" size={32} color={colors.emerald} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No question scheduled right now</Text>
            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 4 }}>
              A new challenge appears every 24 hours.
            </Text>
          </View>
        ) : (
          <View style={[styles.shell, { borderColor: 'rgba(16,185,129,0.35)' }]}>
            <LinearGradient colors={['#0f766e', '#0B1F3A']} style={styles.hero}>
              <View style={styles.badge}>
                <Ionicons name="bulb" size={14} color="#fff" />
                <Text style={styles.badgeText}>Question of the Day</Text>
              </View>
              <Text style={styles.qText}>{question.question}</Text>
            </LinearGradient>
            <View style={[styles.body, { backgroundColor: theme.surface }]}>
              {phase === 'idle' ? (
                <View style={styles.center}>
                  <Text style={[styles.hint, { color: theme.textMuted }]}>
                    Take a moment to think. You have{' '}
                    <Text style={{ fontWeight: '800', color: theme.text }}>{thinkSeconds} seconds</Text> before the
                    answer is revealed.
                  </Text>
                  <Pressable style={styles.primaryBtn} onPress={start}>
                    <Ionicons name="play" size={18} color="#fff" />
                    <Text style={styles.primaryBtnText}>Start thinking</Text>
                  </Pressable>
                </View>
              ) : null}
              {phase === 'thinking' ? (
                <View style={styles.center}>
                  <ThinkTimerRing progress={progress} secondsLeft={left} innerBg={theme.surface} />
                  <Text style={[styles.thinkHint, { color: theme.textMuted }]}>Think carefully…</Text>
                </View>
              ) : null}
              {phase === 'revealed' ? (
                <View style={styles.answerBox}>
                  <View style={styles.answerHeader}>
                    <Ionicons name="bulb" size={18} color="#b45309" />
                    <Text style={styles.answerLabel}>Answer</Text>
                  </View>
                  <Text style={[styles.answerText, { color: theme.text }]}>{revealedAnswer || 'Loading answer…'}</Text>
                  <Pressable style={styles.secondaryBtn} onPress={reset}>
                    <Ionicons name="refresh" size={16} color={colors.navy} />
                    <Text style={styles.secondaryBtnText}>Try again</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  glow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 220,
    opacity: 0.9,
  },
  scroll: { padding: spacing.md, paddingBottom: spacing.xl * 2 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: spacing.md },
  backText: { fontSize: 14, fontWeight: '600' },
  empty: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  emptyTitle: { fontWeight: '700', marginTop: spacing.sm },
  shell: {
    borderRadius: radius.xl,
    overflow: 'hidden',
    marginTop: spacing.md,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 6 },
    elevation: 4,
  },
  hero: { padding: spacing.lg, paddingVertical: spacing.xl },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.15)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1 },
  qText: { color: '#fff', fontSize: 22, fontWeight: '800', lineHeight: 30, marginTop: spacing.md },
  body: { padding: spacing.lg },
  center: { alignItems: 'center', paddingVertical: spacing.md },
  hint: { fontSize: 14, textAlign: 'center', marginBottom: spacing.lg, lineHeight: 22, paddingHorizontal: spacing.sm },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.emerald,
    paddingHorizontal: 24,
    paddingVertical: 14,
    borderRadius: 999,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 3,
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  timerWrap: {
    width: TIMER_SIZE,
    height: TIMER_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerInner: {
    position: 'absolute',
    width: TIMER_SIZE - TIMER_STROKE * 4,
    height: TIMER_SIZE - TIMER_STROKE * 4,
    borderRadius: (TIMER_SIZE - TIMER_STROKE * 4) / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  timerNum: { fontSize: 48, fontWeight: '900', color: colors.emerald },
  thinkHint: { fontSize: 14, fontWeight: '600', marginTop: spacing.lg },
  answerBox: {
    borderRadius: radius.lg,
    backgroundColor: 'rgba(245,158,11,0.12)',
    borderWidth: 1,
    borderColor: 'rgba(245,158,11,0.35)',
    padding: spacing.md,
  },
  answerHeader: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  answerLabel: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', color: '#b45309', letterSpacing: 0.5 },
  answerText: { fontSize: 18, fontWeight: '700', lineHeight: 26, marginTop: 10 },
  secondaryBtn: {
    marginTop: spacing.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: '#fff',
  },
  secondaryBtnText: { fontWeight: '700', color: colors.navy },
});
