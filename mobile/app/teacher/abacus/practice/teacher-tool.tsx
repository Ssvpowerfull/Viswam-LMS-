import { Pressable, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AbacusTeacherToolPanel } from '@/src/components/abacus/AbacusTeacherToolPanel';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { TEACHER_TOOL_LABEL } from '@/src/lib/abacus/practice-utils';
import { colors, spacing } from '@/src/theme';

const PRACTICE_HUB = '/teacher/abacus/practice';

function leaveToPractice(router: ReturnType<typeof useRouter>) {
  // Replace (not push/back): clears Tutorial from the stack so Android back
  // cannot reopen it from Practice.
  router.replace(PRACTICE_HUB);
}

export default function TeacherLmsAbacusTool() {
  const router = useRouter();
  const { loading, profile, error } = useAbacusPortal();

  if (loading) return <LoadingView label="Loading…" />;
  if (error || !profile) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg }}>
        <Text style={{ color: colors.danger }}>{error || 'Could not load'}</Text>
      </View>
    );
  }

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }} edges={['top']}>
      <Pressable
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: 4,
          marginHorizontal: spacing.md,
          marginTop: spacing.sm,
          marginBottom: spacing.xs,
          alignSelf: 'flex-start',
        }}
        onPress={() => leaveToPractice(router)}
        accessibilityRole="button"
      >
        <Ionicons name="chevron-back" size={22} color={colors.emeraldDark} />
        <Text style={{ fontSize: 15, fontWeight: '600', color: colors.emeraldDark }}>
          Back to Practice
        </Text>
      </Pressable>
      <View style={{ paddingHorizontal: spacing.md, paddingBottom: spacing.sm }}>
        <Text style={{ fontSize: 11, fontWeight: '800', letterSpacing: 1, color: colors.emeraldDark }}>
          ABACUS
        </Text>
        <Text style={{ fontSize: 26, fontWeight: '800', color: colors.navy, marginTop: 4 }}>
          {TEACHER_TOOL_LABEL}
        </Text>
      </View>
      <AbacusTeacherToolPanel
        profile={profile}
        onLeave={() => leaveToPractice(router)}
      />
    </SafeAreaView>
  );
}
