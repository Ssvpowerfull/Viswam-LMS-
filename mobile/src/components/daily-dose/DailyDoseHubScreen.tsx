import { LinearGradient } from 'expo-linear-gradient';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useTabBarBottomInset } from '@/src/navigation/useRoleTabBarOptions';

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
  const tabBarInset = useTabBarBottomInset();
  const base = basePath(role);

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: theme.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={[styles.scroll, { paddingBottom: tabBarInset + 28 }]}>
        <LinearGradient
          colors={['#081525', '#143859', '#166B62']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}
        >
          <View style={styles.heroOrbOne} pointerEvents="none" />
          <View style={styles.heroOrbTwo} pointerEvents="none" />
          <View style={styles.heroBadge}>
            <View style={styles.liveDot} />
            <Text style={styles.heroBadgeText}>YOUR DAILY LEARNING RITUAL</Text>
          </View>
          <Text style={styles.heroTitle}>Daily Dose</Text>
          <Text style={styles.heroSub}>
            A fresh word and a new challenge, designed to make every day count.
          </Text>
          <View style={styles.heroFooter}>
            <View style={styles.heroMiniIcon}>
              <Ionicons name="sunny" size={17} color="#132A45" />
            </View>
            <Text style={styles.heroFooterText}>Fresh learning. Every 24 hours.</Text>
          </View>
        </LinearGradient>

        <Pressable
          style={({ pressed }) => [styles.featureCard, pressed && styles.pressed]}
          onPress={() => router.push(`${base}/word` as '/student/daily-dose/word')}
        >
          <LinearGradient
            colors={['#7C2D12', '#EA580C', '#F59E0B']}
            start={{ x: 0, y: 1 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.cardOrb} pointerEvents="none" />
          <View style={styles.cardTop}>
            <View style={styles.cardBadge}>
              <Text style={styles.cardBadgeText}>VOCABULARY</Text>
            </View>
            <View style={styles.roundArrow}>
              <Ionicons name="arrow-up" size={18} color="#fff" style={styles.diagonalArrow} />
            </View>
          </View>
          <View style={styles.cardIcon}>
            <Ionicons name="book-outline" size={28} color="#fff" />
          </View>
          <Text style={styles.cardTitle}>Word of the Day</Text>
          <Text style={styles.cardSub}>
            Discover meaning, context, pronunciation, and memorable examples.
          </Text>
          <View style={styles.cardAction}>
            <Text style={styles.cardActionText}>DISCOVER TODAY&apos;S WORD</Text>
            <View style={styles.cardActionLine} />
          </View>
        </Pressable>

        <Pressable
          style={({ pressed }) => [styles.featureCard, pressed && styles.pressed]}
          onPress={() => router.push(`${base}/question` as '/student/daily-dose/question')}
        >
          <LinearGradient
            colors={['#083344', '#0F766E', '#10B981']}
            start={{ x: 0, y: 1 }}
            end={{ x: 1, y: 0 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.cardOrb} pointerEvents="none" />
          <View style={styles.cardTop}>
            <View style={styles.cardBadge}>
              <Text style={styles.cardBadgeText}>BRAIN CHALLENGE</Text>
            </View>
            <View style={styles.roundArrow}>
              <Ionicons name="arrow-up" size={18} color="#fff" style={styles.diagonalArrow} />
            </View>
          </View>
          <View style={styles.cardIcon}>
            <Ionicons name="bulb-outline" size={29} color="#fff" />
          </View>
          <Text style={styles.cardTitle}>Question of the Day</Text>
          <Text style={styles.cardSub}>
            Focus, think against the clock, and reveal the answer when you are ready.
          </Text>
          <View style={styles.cardAction}>
            <Text style={styles.cardActionText}>TAKE TODAY&apos;S CHALLENGE</Text>
            <View style={styles.cardActionLine} />
          </View>
        </Pressable>

        <View style={[styles.note, { borderColor: theme.border, backgroundColor: theme.surface }]}>
          <View style={styles.noteIcon}>
            <Ionicons name="sparkles" size={16} color="#B8973A" />
          </View>
          <View style={styles.noteCopy}>
            <Text style={[styles.noteTitle, { color: theme.text }]}>Come back tomorrow</Text>
            <Text style={[styles.noteText, { color: theme.textMuted }]}>
              Both experiences refresh automatically with a new daily edition.
            </Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { padding: spacing.md },
  pressed: { opacity: 0.76 },
  hero: {
    minHeight: 270,
    padding: 22,
    borderRadius: 28,
    overflow: 'hidden',
    justifyContent: 'flex-end',
    marginBottom: 18,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.14)',
  },
  heroOrbOne: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    right: -75,
    top: -110,
    backgroundColor: 'rgba(246,217,141,0.13)',
  },
  heroOrbTwo: {
    position: 'absolute',
    width: 150,
    height: 150,
    borderRadius: 75,
    left: -65,
    bottom: -95,
    backgroundColor: 'rgba(16,185,129,0.16)',
  },
  heroBadge: { alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 7, marginBottom: 11 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#F6D98D' },
  heroBadgeText: { color: '#F6D98D', fontSize: 8, fontWeight: '900', letterSpacing: 1.35 },
  heroTitle: { color: '#fff', fontSize: 36, fontWeight: '900', letterSpacing: -1.1 },
  heroSub: { color: 'rgba(255,255,255,0.72)', fontSize: 13, lineHeight: 19, marginTop: 7, maxWidth: 300 },
  heroFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginTop: 20,
    paddingTop: 15,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255,255,255,0.18)',
  },
  heroMiniIcon: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F6D98D',
  },
  heroFooterText: { color: 'rgba(255,255,255,0.7)', fontSize: 11, fontWeight: '700' },
  featureCard: {
    minHeight: 250,
    padding: 19,
    borderRadius: 25,
    overflow: 'hidden',
    marginBottom: 15,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  cardOrb: {
    position: 'absolute',
    width: 180,
    height: 180,
    borderRadius: 90,
    top: -100,
    right: -55,
    backgroundColor: 'rgba(255,255,255,0.13)',
  },
  cardTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: 'rgba(5,12,23,0.22)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.18)',
  },
  cardBadgeText: { color: '#fff', fontSize: 8, fontWeight: '900', letterSpacing: 1.15 },
  roundArrow: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.16)',
  },
  diagonalArrow: { transform: [{ rotate: '45deg' }] },
  cardIcon: {
    width: 54,
    height: 54,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 30,
    backgroundColor: 'rgba(255,255,255,0.15)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.2)',
  },
  cardTitle: { color: '#fff', fontSize: 23, fontWeight: '900', marginTop: 13 },
  cardSub: { color: 'rgba(255,255,255,0.72)', fontSize: 12, marginTop: 5, lineHeight: 18 },
  cardAction: { flexDirection: 'row', alignItems: 'center', gap: 9, marginTop: 18 },
  cardActionText: { color: '#fff', fontSize: 8, fontWeight: '900', letterSpacing: 1.1 },
  cardActionLine: { height: 1, flex: 1, backgroundColor: 'rgba(255,255,255,0.26)' },
  note: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderWidth: 1,
    borderRadius: 18,
    padding: spacing.md,
    marginTop: 2,
  },
  noteIcon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(184,151,58,0.1)',
  },
  noteCopy: { flex: 1 },
  noteTitle: { fontSize: 13, fontWeight: '800' },
  noteText: { fontSize: 11, lineHeight: 16, marginTop: 3 },
});
