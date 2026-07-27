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
import { radius, spacing } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

type Role = 'student' | 'teacher';

type Props = {
  role: Role;
};

export function AbacusPracticeHubScreen({ role }: Props) {
  const router = useRouter();
  const { colors: c } = useAppAppearance();
  const prefix = role === 'teacher' ? '/teacher/abacus/practice' : '/student/abacus/practice';

  return (
    <SafeAreaView style={[styles.root, { backgroundColor: c.bg }]} edges={['top']}>
      <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
        <Pressable
          style={styles.backRow}
          onPress={() => router.replace(lmsAbacusHubPath(role) as Href)}
          accessibilityRole="button"
          accessibilityLabel="Back to Abacus"
        >
          <Ionicons name="chevron-back" size={22} color={c.accent} />
          <Text style={[styles.backText, { color: c.accent }]}>Back to Abacus</Text>
        </Pressable>

        <View style={styles.header}>
          <Text style={[styles.eyebrow, { color: c.accent }]}>Abacus</Text>
          <Text style={[styles.title, { color: c.text }]}>Practice</Text>
          <Text style={[styles.lead, { color: c.textMuted }]}>
            {role === 'teacher'
              ? 'Open the teacher tool or try practice modes at your level.'
              : 'Choose how you want to practice - on screen, with your physical abacus, or through assigned work.'}
          </Text>
        </View>

        {role === 'teacher' ? (
          <View
            style={[
              styles.modesBox,
              { backgroundColor: c.surface, borderColor: c.border },
            ]}
          >
            <View style={[styles.resultsBoxHeader, { borderBottomColor: c.border }]}>
              <Text style={[styles.resultsTitle, { color: c.text }]}>Practice modes</Text>
              <Text style={[styles.resultsLead, { color: c.textMuted }]}>
                Open the teacher tool or try practice at your level.
              </Text>
            </View>
            <AbacusQuickAccessTile
              title={TEACHER_TOOL_LABEL}
              subtitle="Interactive soroban & sample problems"
              onPress={() => router.push(`${prefix}/teacher-tool` as Href)}
              embedded
              showDivider
            />
            <AbacusQuickAccessTile
              title={DIGITAL_PRACTICE_LABEL}
              subtitle="Try questions at your level"
              onPress={() => router.push(`${prefix}/digital` as Href)}
              embedded
              showDivider
            />
            <AbacusQuickAccessTile
              title={PHYSICAL_PRACTICE_LABEL}
              subtitle="Use your abacus, enter answers"
              onPress={() => router.push(`${prefix}/physical` as Href)}
              embedded
            />
          </View>
        ) : (
          <View
            style={[
              styles.modesBox,
              { backgroundColor: c.surface, borderColor: c.border },
            ]}
          >
            <View style={[styles.resultsBoxHeader, { borderBottomColor: c.border }]}>
              <Text style={[styles.resultsTitle, { color: c.text }]}>Practice modes</Text>
              <Text style={[styles.resultsLead, { color: c.textMuted }]}>
                Choose how you want to practice.
              </Text>
            </View>
            <AbacusQuickAccessTile
              title={DIGITAL_PRACTICE_LABEL}
              subtitle="Practice on screen at your level"
              onPress={() => router.push(`${prefix}/digital` as Href)}
              embedded
              showDivider
            />
            <AbacusQuickAccessTile
              title={PHYSICAL_PRACTICE_LABEL}
              subtitle="Use your abacus, enter answers"
              onPress={() => router.push(`${prefix}/physical` as Href)}
              embedded
              showDivider
            />
            <AbacusQuickAccessTile
              title={ASSIGNMENT_LABEL}
              subtitle="Assigned practice & tests"
              onPress={() => router.push(`${prefix}/assessment` as Href)}
              embedded
            />
          </View>
        )}

        <View
          style={[
            styles.modesBox,
            styles.resultsBox,
            { backgroundColor: c.surface, borderColor: c.border },
          ]}
        >
          <View style={[styles.resultsBoxHeader, { borderBottomColor: c.border }]}>
            <Text style={[styles.resultsTitle, { color: c.text }]}>My results</Text>
            <Text style={[styles.resultsLead, { color: c.textMuted }]}>
              View scores from practice and assessment sessions you completed.
            </Text>
          </View>
          <AbacusQuickAccessTile
            title="View my results"
            subtitle="Practice and assessment history for this account"
            onPress={() => router.push(`${prefix}/results` as Href)}
            embedded
          />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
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
  lead: { fontSize: 14, marginTop: 8, lineHeight: 20 },
  modesBox: {
    marginTop: spacing.sm,
    marginHorizontal: spacing.md,
    borderWidth: 1,
    borderRadius: radius.lg,
    overflow: 'hidden',
  },
  resultsBox: {
    marginTop: spacing.lg,
  },
  resultsBoxHeader: {
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.sm,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  resultsTitle: { fontSize: 18, fontWeight: '800' },
  resultsLead: { fontSize: 13, lineHeight: 18 },
});
