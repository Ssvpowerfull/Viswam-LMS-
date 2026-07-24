import { Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { AbacusPortalHeader } from '@/src/components/abacus/AbacusPortalHeader';
import { AbacusTeacherToolPanel } from '@/src/components/abacus/AbacusTeacherToolPanel';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import { useAuth } from '@/src/lib/auth';
import { isLmsAbacusEmbed } from '@/src/lib/product-access';
import { TEACHER_TOOL_LABEL } from '@/src/lib/abacus/practice-utils';
import { colors, spacing } from '@/src/theme';

export default function AbacusTeacherTool() {
  const router = useRouter();
  const { user } = useAuth();
  const fromLms = isLmsAbacusEmbed(user);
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
      <AbacusTeacherToolPanel
        profile={profile}
        onLeave={() => {
          if (fromLms) {
            if (router.canGoBack()) router.back();
            else router.replace('/abacus/teacher');
            return;
          }
          // Tab switch — replace so Android back does not reopen Tutorial.
          router.replace('/abacus/teacher');
        }}
      />
    </View>
  );
}
