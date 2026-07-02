import { Text, View } from 'react-native';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import { AbacusTeacherToolPanel } from '@/src/components/abacus/AbacusTeacherToolPanel';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { TEACHER_TOOL_LABEL } from '@/src/lib/abacus/practice-utils';
import { colors, spacing } from '@/src/theme';

export default function AbacusTeacherTool() {
  const { loading, profile, error } = useAbacusPortal();

  if (loading) return <LoadingView label="Loading…" />;
  if (error || !profile) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg }}>
        <Text style={{ color: colors.danger }}>{error || 'Could not load'}</Text>
      </View>
    );
  }

  const isSchoolLogin = profile.user.isSchoolLogin === true;

  return (
    <View style={{ flex: 1 }}>
      <AbacusPortalHeader
        portalRole="teacher"
        title={TEACHER_TOOL_LABEL}
        subtitle={profile.school?.name || 'Calculator & sample problems'}
        badge={isSchoolLogin ? 'Abacus School' : 'Abacus Teacher'}
      />
      <AbacusTeacherToolPanel profile={profile} />
    </View>
  );
}
