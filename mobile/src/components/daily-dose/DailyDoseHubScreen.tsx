import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { colors, radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

export type DailyDoseRole = 'student' | 'teacher' | 'admin';

function basePath(role: DailyDoseRole) {
  if (role === 'teacher') return '/teacher/daily-dose';
  if (role === 'admin') return '/admin/daily-dose';
  return '/student/daily-dose';
}

type Props = {
  role: DailyDoseRole;
};

export function DailyDoseHubScreen({ role }: Props) {
  const router = useRouter();
  const { colors: theme } = useAppAppearance();
  const base = basePath(role);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.bg }]} edges={['top']}>
      <View
        pointerEvents="none"
        style={styles.glow}
      />
      <ScrollView contentContainerStyle={styles.scroll}>
        <View style={styles.header}>
          <LinearGradient colors={['#fbbf24', '#10b981']} style={styles.logo}>
            <Ionicons name="sunny" size={28} color="#fff" />
          </LinearGradient>
          <Text style={styles.eyebrow}>Daily learning</Text>
          <Text style={[styles.title, { color: theme.text }]}>Daily Dose</Text>
          <Text style={[styles.sub, { color: theme.textMuted }]}>
            Fresh vocabulary and a brain teaser every 24 hours — pick one to begin.
          </Text>
        </View>

        <Pressable
          style={[styles.card, styles.wordCard, { borderColor: 'rgba(245,158,11,0.35)', backgroundColor: theme.surface }]}
          onPress={() => router.push(`${base}/word` as '/student/daily-dose/word')}
        >
          <LinearGradient colors={['#f59e0b', '#ea580c']} style={styles.cardIcon}>
            <Ionicons name="book" size={26} color="#fff" />
          </LinearGradient>
          <View style={styles.copy}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Word of the Day</Text>
            <Text style={[styles.cardSub, { color: theme.textMuted }]}>
              Learn a new word with meanings, examples & more
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color="#b45309" />
        </Pressable>

        <Pressable
          style={[styles.card, styles.qCard, { borderColor: 'rgba(16,185,129,0.35)', backgroundColor: theme.surface }]}
          onPress={() => router.push(`${base}/question` as '/student/daily-dose/question')}
        >
          <LinearGradient colors={['#10b981', '#0f766e']} style={styles.cardIcon}>
            <Ionicons name="bulb" size={26} color="#fff" />
          </LinearGradient>
          <View style={styles.copy}>
            <Text style={[styles.cardTitle, { color: theme.text }]}>Question of the Day</Text>
            <Text style={[styles.cardSub, { color: theme.textMuted }]}>
              Think timer challenge — answer unlocks when time ends
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={22} color="#047857" />
        </Pressable>

        <View style={[styles.note, { borderColor: theme.border, backgroundColor: 'rgba(16,185,129,0.06)' }]}>
          <Ionicons name="sparkles" size={16} color="#f59e0b" />
          <Text style={[styles.noteText, { color: theme.textMuted }]}>
            New content rotates every 24 hours for all schools
          </Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  glow: {
    position: 'absolute',
    top: -40,
    alignSelf: 'center',
    width: '120%',
    height: 200,
    borderRadius: 999,
    backgroundColor: 'rgba(16,185,129,0.18)',
    opacity: 0.6,
  },
  scroll: { padding: spacing.md, paddingBottom: spacing.xl * 2 },
  header: { alignItems: 'center', marginBottom: spacing.lg },
  logo: {
    width: 56,
    height: 56,
    borderRadius: radius.xl,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.sm,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: '#047857',
    textTransform: 'uppercase',
    letterSpacing: 2,
  },
  title: { fontSize: 28, fontWeight: '900', marginTop: 4 },
  sub: { fontSize: 13, textAlign: 'center', lineHeight: 20, marginTop: 8, maxWidth: 320 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    borderRadius: radius.xl,
    borderWidth: 1,
    padding: spacing.md,
    marginBottom: spacing.md,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 2,
  },
  wordCard: {},
  qCard: {},
  cardIcon: {
    width: 56,
    height: 56,
    borderRadius: radius.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  copy: { flex: 1 },
  cardTitle: { fontSize: 17, fontWeight: '900' },
  cardSub: { fontSize: 12, marginTop: 4, lineHeight: 17 },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderWidth: 1,
    borderRadius: radius.lg,
    padding: spacing.md,
    marginTop: spacing.sm,
  },
  noteText: { fontSize: 12, fontWeight: '600', flex: 1 },
});
