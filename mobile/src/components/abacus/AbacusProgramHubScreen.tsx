import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { MY_CLASSES_LABEL, pathsScreenPath } from '@/src/lib/paths-navigation';
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import type { AppAppearanceColors } from '@/src/theme/app-appearance';

type Role = 'student' | 'teacher';

type Props = {
  role: Role;
};

function HubSectionCard({
  title,
  subtitle,
  icon,
  onPress,
  accent = 'emerald',
  c,
  isDark,
}: {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  accent?: 'emerald' | 'gold' | 'navy';
  c: AppAppearanceColors;
  isDark: boolean;
}) {
  const accentBg = isDark
    ? c.accentMuted
    : accent === 'gold'
      ? '#fef3c7'
      : accent === 'navy'
        ? '#e2e8f0'
        : '#dcfce7';
  const accentColor = isDark
    ? c.accent
    : accent === 'gold'
      ? '#b45309'
      : accent === 'navy'
        ? '#1A3557'
        : '#165C3D';

  return (
    <Pressable
      style={({ pressed }) => [
        styles.hubCard,
        { backgroundColor: c.surface, borderColor: c.border },
        pressed && { opacity: 0.92, backgroundColor: c.surfaceElevated },
      ]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={[styles.hubIcon, { backgroundColor: accentBg }]}>
        <Ionicons name={icon} size={22} color={accentColor} />
      </View>
      <View style={styles.hubText}>
        <Text style={[styles.hubTitle, { color: c.text }]}>{title}</Text>
        <Text style={[styles.hubSub, { color: c.textMuted }]}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={c.textMuted} />
    </Pressable>
  );
}

export function AbacusProgramHubScreen({ role }: Props) {
  const router = useRouter();
  const { loading, profile, error } = useAbacusPortal({ role });
  const { isDark, colors: c } = useAppAppearance();

  if (loading) {
    return <LoadingView label="Loading Abacus…" icon="calculator-outline" />;
  }

  if (error) {
    return (
      <SafeAreaView style={[styles.errorRoot, { backgroundColor: c.bg }]} edges={['top']}>
        <Text style={[styles.errorText, { color: c.danger }]}>{error}</Text>
      </SafeAreaView>
    );
  }

  const prefix = role === 'teacher' ? '/teacher/abacus' : '/student/abacus';
  const goBackToPrograms = () => {
    if (role === 'teacher') {
      router.push(pathsScreenPath('teacher'));
      return;
    }
    router.push('/student/learn');
  };

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable
          style={styles.backRow}
          onPress={goBackToPrograms}
          accessibilityRole="button"
          accessibilityLabel={`Back to ${MY_CLASSES_LABEL}`}
        >
          <Ionicons name="chevron-back" size={22} color={c.accent} />
          <Text style={[styles.backText, { color: c.accent }]}>Back to {MY_CLASSES_LABEL}</Text>
        </Pressable>
        <View style={styles.header}>
          <Text style={[styles.eyebrow, { color: c.accent }]}>My Programs</Text>
          <Text style={[styles.title, { color: c.text }]}>Abacus</Text>
          {profile?.school?.name ? (
            <Text style={[styles.school, { color: c.textMuted }]}>{profile.school.name}</Text>
          ) : null}
          <Text style={[styles.lead, { color: c.textMuted }]}>
            Learn about the soroban, practice daily, and watch lesson videos.
          </Text>
        </View>

        <HubSectionCard
          title="About Abacus"
          subtitle="Study guide for parts, finger technique, and soroban basics"
          icon="book-outline"
          accent="gold"
          onPress={() => router.push(`${prefix}/about` as Href)}
          c={c}
          isDark={isDark}
        />
        {role === 'teacher' ? (
          <>
            <HubSectionCard
              title="Student reports"
              subtitle={
                (profile?.stats?.students ?? profile?.students?.length ?? 0) > 0
                  ? `${profile?.stats?.students ?? profile?.students?.length ?? 0} assigned — open scores`
                  : 'View practice and assessment reports'
              }
              icon="clipboard-outline"
              accent="gold"
              onPress={() => router.push('/teacher/abacus/reports' as Href)}
              c={c}
              isDark={isDark}
            />
            <HubSectionCard
              title="My students"
              subtitle={
                (profile?.stats?.students ?? profile?.students?.length ?? 0) > 0
                  ? `${profile?.stats?.students ?? profile?.students?.length ?? 0} assigned`
                  : 'View students assigned to you'
              }
              icon="people-outline"
              accent="navy"
              onPress={() => router.push('/teacher/abacus/students' as Href)}
              c={c}
              isDark={isDark}
            />
          </>
        ) : null}
        <HubSectionCard
          title="Practice"
          subtitle="Digital practice, physical abacus drills, and assessments"
          icon="calculator-outline"
          accent="emerald"
          onPress={() => router.push(`${prefix}/practice` as Href)}
          c={c}
          isDark={isDark}
        />
        <HubSectionCard
          title="Video Classes"
          subtitle="Lesson videos and learning materials for your level"
          icon="play-circle-outline"
          accent="navy"
          onPress={() => router.push(`${prefix}/videos` as Href)}
          c={c}
          isDark={isDark}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  scroll: { paddingBottom: spacing.xl },
  errorRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
  },
  errorText: { textAlign: 'center' },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 15, fontWeight: '600' },
  header: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
    textTransform: 'uppercase',
  },
  title: { fontSize: 26, fontWeight: '800', marginTop: 4 },
  school: { fontSize: 13, marginTop: 4 },
  lead: { fontSize: 14, marginTop: 8, lineHeight: 20 },
  hubCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: spacing.md,
    marginBottom: 10,
    padding: spacing.md,
    borderRadius: radius.lg,
    borderWidth: 1,
  },
  hubIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubText: { flex: 1, minWidth: 0 },
  hubTitle: { fontSize: 16, fontWeight: '700' },
  hubSub: { fontSize: 12, marginTop: 2, lineHeight: 17 },
});
