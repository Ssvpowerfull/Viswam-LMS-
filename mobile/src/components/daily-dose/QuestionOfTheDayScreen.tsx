import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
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
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';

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
  const tabBarInset = useTabBarBottomInset();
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

  const [loadError, setLoadError] = useState('');
  const [revealError, setRevealError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTodayDailyDose({ type: 'question' });
      const q = data?.question ?? null;
      setQuestion(q);
      setSecondsUntilNext(data?.secondsUntilNext ?? q?.secondsUntilNext ?? 0);
      setLoadError('');
    } catch (err) {
      // keep the last good question on a failed 60s refresh
      setLoadError(loadErrorMessage(err, 'Question of the Day'));
    }
    setLoading(false);
  }, []);

  const revealAnswer = async () => {
    setRevealError('');
    setRevealedAnswer('');
    try {
      const data = await fetchTodayDailyDose({ type: 'question', revealAnswer: true });
      setRevealedAnswer(data?.question?.answer || 'No answer was added for this question.');
    } catch (err) {
      setRevealError(loadErrorMessage(err, 'the answer'));
    }
  };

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
          void revealAnswer();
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
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: tabBarInset + 28 }]}>
        <Pressable style={styles.back} onPress={() => router.replace(hubHref(role) as '/student/daily-dose')}>
          <Ionicons name="chevron-back" size={18} color={theme.text} />
          <Text style={[styles.backText, { color: theme.text }]}>Daily Dose</Text>
        </Pressable>

        <DailyDoseCountdown secondsUntilNext={secondsUntilNext} />

        {loadError ? <LoadErrorView message={loadError} onRetry={() => void load()} /> : null}

        {loadError && !question?.question ? null : !question?.question ? (
          <View style={[styles.empty, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <Ionicons name="sparkles" size={32} color={colors.emerald} />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No question scheduled right now</Text>
            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 4 }}>
              A new challenge appears every 24 hours.
            </Text>
          </View>
        ) : (
          <View style={[styles.shell, { borderColor: 'rgba(16,185,129,0.35)' }]}>
            <LinearGradient
              colors={['#052E35', '#0F766E', '#10B981']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              <View style={styles.heroOrb} pointerEvents="none" />
              <View style={styles.badge}>
                <Ionicons name="sparkles" size={12} color="#D1FAE5" />
                <Text style={styles.badgeText}>TODAY&apos;S BRAIN CHALLENGE</Text>
              </View>
              <Text style={styles.qText}>{question.question}</Text>
              <View style={styles.heroFooter}>
                <Ionicons name="flash-outline" size={17} color="#fff" />
                <Text style={styles.heroFooterText}>Focus. Think. Reveal.</Text>
              </View>
            </LinearGradient>
            <View style={[styles.body, { backgroundColor: theme.surface }]}>
              {phase === 'idle' ? (
                <View style={styles.center}>
                  <View style={styles.phaseIcon}>
                    <Ionicons name="hourglass-outline" size={25} color={colors.emerald} />
                  </View>
                  <Text style={[styles.phaseTitle, { color: theme.text }]}>Ready to begin?</Text>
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
                  <Text style={styles.thinkingKicker}>YOUR THINKING TIME</Text>
                  <ThinkTimerRing progress={progress} secondsLeft={left} innerBg={theme.surface} />
                  <Text style={[styles.thinkHint, { color: theme.textMuted }]}>
                    Trust your reasoning. The answer is coming.
                  </Text>
                </View>
              ) : null}
              {phase === 'revealed' ? (
                <View style={styles.answerBox}>
                  <View style={styles.answerHeader}>
                    <View style={styles.answerIcon}>
                      <Ionicons name="checkmark" size={17} color="#fff" />
                    </View>
                    <View>
                      <Text style={styles.answerKicker}>MOMENT OF TRUTH</Text>
                      <Text style={[styles.answerLabel, { color: theme.text }]}>The answer</Text>
                    </View>
                  </View>
                  {revealError ? (
                    <LoadErrorView message={revealError} onRetry={() => void revealAnswer()} />
                  ) : (
                    <Text style={[styles.answerText, { color: theme.text }]}>{revealedAnswer || 'Loading answer…'}</Text>
                  )}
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
  scroll: { padding: spacing.md },
  back: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 40,
    paddingHorizontal: 11,
    marginBottom: 8,
    borderRadius: 999,
    backgroundColor: 'rgba(16,185,129,0.1)',
  },
  backText: { fontSize: 13, fontWeight: '800' },
  empty: {
    borderWidth: 1,
    borderRadius: radius.xl,
    padding: spacing.xl,
    alignItems: 'center',
    marginTop: spacing.md,
  },
  emptyTitle: { fontWeight: '700', marginTop: spacing.sm },
  shell: {
    borderRadius: 28,
    overflow: 'hidden',
    marginTop: 14,
    borderWidth: 1,
  },
  hero: {
    minHeight: 300,
    padding: 22,
    justifyContent: 'flex-end',
    overflow: 'hidden',
  },
  heroOrb: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    right: -80,
    top: -110,
    backgroundColor: 'rgba(255,255,255,0.13)',
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(5,46,53,0.28)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(209,250,229,0.22)',
  },
  badgeText: { color: '#D1FAE5', fontSize: 8, fontWeight: '900', letterSpacing: 1.15 },
  qText: { color: '#fff', fontSize: 24, fontWeight: '900', lineHeight: 32, marginTop: 25, letterSpacing: -0.35 },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 24,
    paddingTop: 15,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.2)',
  },
  heroFooterText: { color: 'rgba(255,255,255,0.72)', fontSize: 11, fontWeight: '700' },
  body: { padding: 18 },
  center: { alignItems: 'center', paddingVertical: spacing.md },
  phaseIcon: {
    width: 58,
    height: 58,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
    backgroundColor: 'rgba(16,185,129,0.1)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.18)',
  },
  phaseTitle: { fontSize: 20, fontWeight: '900', letterSpacing: -0.3, marginBottom: 7 },
  hint: { fontSize: 14, textAlign: 'center', marginBottom: spacing.lg, lineHeight: 22, paddingHorizontal: spacing.sm },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.emerald,
    minHeight: 52,
    paddingHorizontal: 25,
    borderRadius: 16,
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
  thinkingKicker: {
    color: colors.emerald,
    fontSize: 8,
    fontWeight: '900',
    letterSpacing: 1.2,
    marginBottom: 18,
  },
  thinkHint: { fontSize: 13, lineHeight: 19, fontWeight: '600', marginTop: spacing.lg, textAlign: 'center' },
  answerBox: {
    borderRadius: 20,
    backgroundColor: 'rgba(16,185,129,0.08)',
    borderWidth: 1,
    borderColor: 'rgba(16,185,129,0.24)',
    padding: 17,
  },
  answerHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  answerIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.emerald,
  },
  answerKicker: { color: colors.emerald, fontSize: 7.5, fontWeight: '900', letterSpacing: 1 },
  answerLabel: { fontSize: 15, fontWeight: '900', marginTop: 2 },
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
