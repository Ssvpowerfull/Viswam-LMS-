import { LoadErrorView } from '@/src/components/LoadErrorView';
import { loadErrorMessage } from '@/src/lib/http-error';
import { useCallback, useEffect, useState } from 'react';
import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { LoadingView } from '@/src/components/LoadingView';
import { fetchTodayDailyDose, type DailyDoseEntry } from '@/src/lib/daily-dose-api';
import { DailyDoseCountdown } from '@/src/components/daily-dose/DailyDoseCountdown';
import { colors, radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';

type Role = 'student' | 'teacher' | 'admin';

function hubHref(role: Role) {
  if (role === 'teacher') return '/teacher/daily-dose';
  if (role === 'admin') return '/admin/daily-dose';
  return '/student/daily-dose';
}

export function WordOfTheDayScreen({ role }: { role: Role }) {
  const router = useRouter();
  const { colors: theme } = useAppAppearance();
  const tabBarInset = useTabBarBottomInset();
  const [loading, setLoading] = useState(true);
  const [word, setWord] = useState<DailyDoseEntry | null>(null);
  const [secondsUntilNext, setSecondsUntilNext] = useState(0);

  const [loadError, setLoadError] = useState('');
  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchTodayDailyDose({ type: 'word' });
      setWord(data?.word ?? null);
      setSecondsUntilNext(data?.secondsUntilNext ?? data?.word?.secondsUntilNext ?? 0);
      setLoadError('');
    } catch (err) {
      setLoadError(loadErrorMessage(err, 'Word of the Day'));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    const id = setInterval(() => void load(), 60_000);
    return () => clearInterval(id);
  }, [load]);

  if (loading) return <LoadingView label="Loading Word of the Day…" icon="book-outline" />;

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: tabBarInset + 28 }]}>
        <Pressable style={styles.back} onPress={() => router.replace(hubHref(role) as '/student/daily-dose')}>
          <Ionicons name="chevron-back" size={18} color={theme.text} />
          <Text style={[styles.backText, { color: theme.text }]}>Daily Dose</Text>
        </Pressable>

        <DailyDoseCountdown secondsUntilNext={secondsUntilNext} />

        {loadError ? <LoadErrorView message={loadError} onRetry={() => void load()} /> : null}

        {loadError && !word ? null : !word ? (
          <View style={[styles.empty, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <Ionicons name="sparkles" size={32} color="#f59e0b" />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No word scheduled right now</Text>
            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 4 }}>
              Check back when the next 24-hour slot begins.
            </Text>
          </View>
        ) : (
          <>
            <LinearGradient
              colors={['#431407', '#9A3412', '#EA580C', '#F59E0B']}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.hero}
            >
              <View style={styles.heroOrb} pointerEvents="none" />
              <View style={styles.badge}>
                <Ionicons name="sparkles" size={12} color="#FFF2C7" />
                <Text style={styles.badgeText}>TODAY&apos;S VOCABULARY</Text>
              </View>
              {word.heading ? <Text style={styles.wordHeading}>{word.heading}</Text> : null}
              <Text style={styles.wordTitle}>{word.word}</Text>
              <View style={styles.heroFooter}>
                <Ionicons name="book-outline" size={17} color="#fff" />
                <Text style={styles.heroFooterText}>Learn it. Use it. Remember it.</Text>
              </View>
            </LinearGradient>
            <View style={styles.sectionHeading}>
              <View>
                <Text style={styles.sectionKicker}>GO DEEPER</Text>
                <Text style={[styles.sectionTitle, { color: theme.text }]}>Explore the word</Text>
              </View>
              <View style={styles.sectionIcon}>
                <Ionicons name="language-outline" size={18} color="#B45309" />
              </View>
            </View>
            <View style={styles.body}>
              {(word.detailFields || []).map((field, i) => (
                <View
                  key={`${field.label}-${i}`}
                  style={[styles.fieldBlock, { borderColor: theme.border, backgroundColor: theme.surface }]}
                >
                  <View style={styles.fieldTop}>
                    <View style={styles.fieldNumber}>
                      <Text style={styles.fieldNumberText}>{String(i + 1).padStart(2, '0')}</Text>
                    </View>
                    <Text style={styles.fieldLabel}>{field.label}</Text>
                  </View>
                  <Text style={[styles.fieldBody, { color: theme.textSecondary }]}>
                    {field.details}
                  </Text>
                </View>
              ))}
            </View>
          </>
        )}

        <Pressable style={styles.refreshBtn} onPress={() => void load()}>
          <Ionicons name="refresh-outline" size={16} color={theme.textMuted} />
          <Text style={[styles.refreshText, { color: theme.textMuted }]}>Refresh today&apos;s word</Text>
        </Pressable>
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
    backgroundColor: 'rgba(184,151,58,0.1)',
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
  hero: {
    minHeight: 310,
    padding: 22,
    marginTop: 14,
    borderRadius: 28,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.15)',
  },
  heroOrb: {
    position: 'absolute',
    width: 230,
    height: 230,
    borderRadius: 115,
    right: -80,
    top: -105,
    backgroundColor: 'rgba(255,255,255,0.13)',
  },
  badge: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(67,20,7,0.34)',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: 'rgba(255,242,199,0.25)',
  },
  badgeText: { color: '#FFF2C7', fontSize: 8, fontWeight: '900', letterSpacing: 1.2 },
  wordHeading: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 10,
    fontWeight: '900',
    textTransform: 'uppercase',
    letterSpacing: 1.7,
    marginTop: 26,
  },
  wordTitle: {
    color: '#fff',
    fontSize: 46,
    lineHeight: 54,
    fontWeight: '900',
    marginTop: 7,
    letterSpacing: -1.1,
  },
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
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 25,
    marginBottom: 13,
  },
  sectionKicker: { color: '#B45309', fontSize: 8, fontWeight: '900', letterSpacing: 1.2 },
  sectionTitle: { fontSize: 22, fontWeight: '900', letterSpacing: -0.35, marginTop: 3 },
  sectionIcon: {
    width: 40,
    height: 40,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245,158,11,0.1)',
  },
  body: { gap: 12 },
  fieldBlock: { borderWidth: 1, borderRadius: 19, padding: 16 },
  fieldTop: { flexDirection: 'row', alignItems: 'center', gap: 9 },
  fieldNumber: {
    minWidth: 28,
    height: 28,
    paddingHorizontal: 5,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(245,158,11,0.12)',
  },
  fieldNumberText: { color: '#B45309', fontSize: 8, fontWeight: '900' },
  fieldLabel: { fontSize: 10, fontWeight: '900', textTransform: 'uppercase', color: '#B45309', letterSpacing: 0.8 },
  fieldBody: { fontSize: 14, lineHeight: 22, marginTop: 11, fontWeight: '500' },
  refreshBtn: {
    alignSelf: 'center',
    marginTop: spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    paddingVertical: 11,
    paddingHorizontal: 16,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  refreshText: { fontWeight: '700', fontSize: 11 },
});
