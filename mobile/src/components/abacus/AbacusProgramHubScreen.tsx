import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { lmsAbacusHubPath } from '@/src/lib/abacus-navigation';
import { MY_CLASSES_LABEL, pathsScreenPath } from '@/src/lib/paths-navigation';
import { colors, radius, spacing } from '@/src/theme';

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
}: {
  title: string;
  subtitle: string;
  icon: keyof typeof Ionicons.glyphMap;
  onPress: () => void;
  accent?: 'emerald' | 'gold' | 'navy';
}) {
  const accentBg =
    accent === 'gold' ? '#fef3c7' : accent === 'navy' ? '#e2e8f0' : colors.surfaceMint;
  const accentColor =
    accent === 'gold' ? '#b45309' : accent === 'navy' ? colors.navy : colors.emeraldDark;

  return (
    <Pressable
      style={({ pressed }) => [styles.hubCard, pressed && styles.hubCardPressed]}
      onPress={onPress}
      accessibilityRole="button"
    >
      <View style={[styles.hubIcon, { backgroundColor: accentBg }]}>
        <Ionicons name={icon} size={22} color={accentColor} />
      </View>
      <View style={styles.hubText}>
        <Text style={styles.hubTitle}>{title}</Text>
        <Text style={styles.hubSub}>{subtitle}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

export function AbacusProgramHubScreen({ role }: Props) {
  const router = useRouter();
  const { loading, profile, error } = useAbacusPortal({ role });

  if (loading) {
    return <LoadingView label="Loading Abacus…" icon="calculator-outline" />;
  }

  if (error) {
    return (
      <SafeAreaView style={styles.errorRoot} edges={['top']}>
        <Text style={styles.errorText}>{error}</Text>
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
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable
          style={styles.backRow}
          onPress={goBackToPrograms}
          accessibilityRole="button"
          accessibilityLabel={`Back to ${MY_CLASSES_LABEL}`}
        >
          <Ionicons name="chevron-back" size={22} color={colors.emeraldDark} />
          <Text style={styles.backText}>Back to {MY_CLASSES_LABEL}</Text>
        </Pressable>
        <View style={styles.header}>
          <Text style={styles.eyebrow}>My Programs</Text>
          <Text style={styles.title}>Abacus</Text>
          {profile?.school?.name ? (
            <Text style={styles.school}>{profile.school.name}</Text>
          ) : null}
          <Text style={styles.lead}>
            Learn about the soroban, practice daily, and watch lesson videos.
          </Text>
        </View>

        <HubSectionCard
          title="About Abacus"
          subtitle="Study guide for parts, finger technique, and soroban basics"
          icon="book-outline"
          accent="gold"
          onPress={() => router.push(`${prefix}/about` as Href)}
        />
        <HubSectionCard
          title="Practice"
          subtitle="Digital practice, physical abacus drills, and assessments"
          icon="calculator-outline"
          accent="emerald"
          onPress={() => router.push(`${prefix}/practice` as Href)}
        />
        <HubSectionCard
          title="Video Classes"
          subtitle="Lesson videos and learning materials for your level"
          icon="play-circle-outline"
          accent="navy"
          onPress={() => router.push(`${prefix}/videos` as Href)}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingBottom: spacing.xl },
  errorRoot: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.bg,
  },
  errorText: { color: colors.danger, textAlign: 'center' },
  backRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginHorizontal: spacing.md,
    marginTop: spacing.sm,
    marginBottom: spacing.xs,
    alignSelf: 'flex-start',
  },
  backText: { fontSize: 15, fontWeight: '600', color: colors.emeraldDark },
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
    color: colors.emeraldDark,
  },
  title: { fontSize: 26, fontWeight: '800', color: colors.navy, marginTop: 4 },
  school: { fontSize: 13, color: colors.textMuted, marginTop: 4 },
  lead: { fontSize: 14, color: colors.textMuted, marginTop: 8, lineHeight: 20 },
  hubCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: spacing.md,
    marginBottom: 10,
    padding: spacing.md,
    borderRadius: radius.lg,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hubCardPressed: { opacity: 0.92, backgroundColor: colors.surfaceLight },
  hubIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hubText: { flex: 1, minWidth: 0 },
  hubTitle: { fontSize: 16, fontWeight: '700', color: colors.navy },
  hubSub: { fontSize: 12, color: colors.textMuted, marginTop: 2, lineHeight: 17 },
});
