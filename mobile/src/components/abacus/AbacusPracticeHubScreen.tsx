import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useRouter, type Href } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AbacusQuickAccessTile } from '@/src/components/abacus/AbacusQuickAccessTile';
import {
  ASSIGNMENT_LABEL,
  DIGITAL_PRACTICE_LABEL,
  PHYSICAL_PRACTICE_LABEL,
  TEACHER_TOOL_LABEL,
} from '@/src/lib/abacus/practice-utils';
import { lmsAbacusHubPath } from '@/src/lib/abacus-navigation';
import { colors, radius, spacing } from '@/src/theme';

type Role = 'student' | 'teacher';

type Props = {
  role: Role;
};

export function AbacusPracticeHubScreen({ role }: Props) {
  const router = useRouter();
  const prefix = role === 'teacher' ? '/teacher/abacus/practice' : '/student/abacus/practice';

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable
          style={styles.backRow}
          onPress={() => router.push(lmsAbacusHubPath(role))}
          accessibilityRole="button"
          accessibilityLabel="Back to Abacus"
        >
          <Ionicons name="chevron-back" size={22} color={colors.emeraldDark} />
          <Text style={styles.backText}>Back to Abacus</Text>
        </Pressable>

        <View style={styles.header}>
          <Text style={styles.eyebrow}>Abacus</Text>
          <Text style={styles.title}>Practice</Text>
          <Text style={styles.lead}>
            {role === 'teacher'
              ? 'Open the teacher tool or try practice modes at your level.'
              : 'Choose how you want to practice — on screen, with your physical abacus, or through assigned work.'}
          </Text>
        </View>

        {role === 'teacher' ? (
          <>
            <AbacusQuickAccessTile
              title={TEACHER_TOOL_LABEL}
              subtitle="Interactive soroban & sample problems"
              onPress={() => router.push(`${prefix}/teacher-tool` as Href)}
            />
            <AbacusQuickAccessTile
              title={DIGITAL_PRACTICE_LABEL}
              subtitle="Try questions at your level"
              onPress={() => router.push(`${prefix}/digital` as Href)}
            />
            <AbacusQuickAccessTile
              title={PHYSICAL_PRACTICE_LABEL}
              subtitle="Use your abacus, enter answers"
              onPress={() => router.push(`${prefix}/physical` as Href)}
            />
          </>
        ) : (
          <>
            <AbacusQuickAccessTile
              title={DIGITAL_PRACTICE_LABEL}
              subtitle="Practice on screen at your level"
              onPress={() => router.push(`${prefix}/digital` as Href)}
            />
            <AbacusQuickAccessTile
              title={PHYSICAL_PRACTICE_LABEL}
              subtitle="Use your abacus, enter answers"
              onPress={() => router.push(`${prefix}/physical` as Href)}
            />
            <AbacusQuickAccessTile
              title={ASSIGNMENT_LABEL}
              subtitle="Assigned practice & tests"
              onPress={() => router.push(`${prefix}/assessment` as Href)}
            />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  scroll: { paddingBottom: spacing.xl },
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
  lead: { fontSize: 14, color: colors.textMuted, marginTop: 8, lineHeight: 20 },
});
