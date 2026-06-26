import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AbacusPracticeFlow } from '@/src/components/abacus/AbacusPracticeFlow';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { colors, spacing } from '@/src/theme';

export default function AbacusStudentPhysical() {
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
    <AbacusPracticeFlow
      mode="physical-practice"
      profile={profile}
      badge="Abacus Student"
      portalRole="student"
      onViewAllResults={() => router.push('/abacus/student/results')}
    />
  );
}
