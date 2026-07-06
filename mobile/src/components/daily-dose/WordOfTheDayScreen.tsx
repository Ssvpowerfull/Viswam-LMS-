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

type Role = 'student' | 'teacher' | 'admin';

function hubHref(role: Role) {
  if (role === 'teacher') return '/teacher/daily-dose';
  if (role === 'admin') return '/admin/daily-dose';
  return '/student/daily-dose';
}

export function WordOfTheDayScreen({ role }: { role: Role }) {
  const router = useRouter();
  const { colors: theme } = useAppAppearance();
  const [loading, setLoading] = useState(true);
  const [word, setWord] = useState<DailyDoseEntry | null>(null);
  const [secondsUntilNext, setSecondsUntilNext] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    const data = await fetchTodayDailyDose({ type: 'word' });
    setWord(data?.word ?? null);
    setSecondsUntilNext(data?.secondsUntilNext ?? data?.word?.secondsUntilNext ?? 0);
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
      <ScrollView contentContainerStyle={styles.scroll}>
        <Pressable style={styles.back} onPress={() => router.replace(hubHref(role) as '/student/daily-dose')}>
          <Ionicons name="arrow-back" size={18} color={theme.textMuted} />
          <Text style={[styles.backText, { color: theme.textMuted }]}>Back to Daily Dose</Text>
        </Pressable>

        <DailyDoseCountdown secondsUntilNext={secondsUntilNext} />

        {!word ? (
          <View style={[styles.empty, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <Ionicons name="sparkles" size={32} color="#f59e0b" />
            <Text style={[styles.emptyTitle, { color: theme.text }]}>No word scheduled right now</Text>
            <Text style={{ color: theme.textMuted, textAlign: 'center', marginTop: 4 }}>
              Check back when the next 24-hour slot begins.
            </Text>
          </View>
        ) : (
          <View style={[styles.shell, { borderColor: 'rgba(245,158,11,0.35)' }]}>
            <LinearGradient colors={['#f59e0b', '#ea580c', '#9a3412']} style={styles.hero}>
              <View style={styles.badge}>
                <Ionicons name="book" size={14} color="#fff" />
                <Text style={styles.badgeText}>Word of the Day</Text>
              </View>
              {word.heading ? <Text style={styles.wordHeading}>{word.heading}</Text> : null}
              <Text style={styles.wordTitle}>{word.word}</Text>
            </LinearGradient>
            <View style={[styles.body, { backgroundColor: theme.surface }]}>
              {(word.detailFields || []).map((field, i) => (
                <View
                  key={`${field.label}-${i}`}
                  style={[styles.fieldBlock, { borderColor: theme.border, backgroundColor: 'rgba(245,158,11,0.06)' }]}
                >
                  <Text style={styles.fieldLabel}>{field.label}</Text>
                  <Text style={[styles.fieldBody, { color: theme.text }]}>{field.details}</Text>
                </View>
              ))}
            </View>
          </View>
        )}

        <Pressable style={styles.refreshBtn} onPress={() => void load()}>
          <Text style={styles.refreshText}>Refresh</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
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
  hero: { padding: spacing.lg, paddingVertical: spacing.xl, alignItems: 'center' },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.2)',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  badgeText: { color: '#fff', fontSize: 11, fontWeight: '800', textTransform: 'uppercase', letterSpacing: 1 },
  wordHeading: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    fontWeight: '800',
    textTransform: 'uppercase',
    letterSpacing: 2,
    marginTop: spacing.md,
  },
  wordTitle: { color: '#fff', fontSize: 44, fontWeight: '900', marginTop: spacing.sm, textAlign: 'center' },
  body: { padding: spacing.lg, gap: spacing.md },
  fieldBlock: { borderWidth: 1, borderRadius: radius.lg, padding: spacing.md },
  fieldLabel: { fontSize: 11, fontWeight: '800', textTransform: 'uppercase', color: '#b45309', letterSpacing: 0.5 },
  fieldBody: { fontSize: 15, lineHeight: 22, marginTop: 6, fontWeight: '500' },
  refreshBtn: {
    alignSelf: 'center',
    marginTop: spacing.lg,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
  },
  refreshText: { fontWeight: '700', color: colors.navy },
});
