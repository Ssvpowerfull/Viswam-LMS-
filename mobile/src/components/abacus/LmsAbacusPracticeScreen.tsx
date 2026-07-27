import { useRouter } from 'expo-router';
import { Text, View } from 'react-native';
import { AbacusPracticeFlow } from '@/src/components/abacus/AbacusPracticeFlow';
import { LoadingView } from '@/src/components/LoadingView';
import { useAbacusPortal } from '@/src/hooks/useAbacusPortal';
import type { PracticeMode } from '@/src/lib/abacus/practice-utils';
import type { AbacusPortalRole } from '@/src/components/abacus/AbacusModeTopNav';
import { colors, spacing } from '@/src/theme';

type Props = {
  mode: PracticeMode;
  portalRole: AbacusPortalRole;
  routeBase: string;
  badge: string;
};

export function LmsAbacusPracticeScreen({ mode, portalRole, routeBase, badge }: Props) {
  const router = useRouter();
  const { loading, profile, error } = useAbacusPortal();
  const backToPractice = () =>
    router.push(
      (portalRole === 'teacher'
        ? '/teacher/abacus/practice'
        : '/student/abacus/practice') as '/',
    );
  const viewAllResults = () =>
    router.push(
      (portalRole === 'teacher'
        ? '/teacher/abacus/practice/results'
        : '/student/abacus/practice/results') as '/',
    );

  if (loading) return <LoadingView label="Loading Abacus…" />;
  if (error || !profile) {
    return (
      <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg }}>
        <Text style={{ color: colors.danger }}>{error || 'Could not load'}</Text>
      </View>
    );
  }

  return (
    <AbacusPracticeFlow
      mode={mode}
      profile={profile}
      badge={badge}
      portalRole={portalRole}
      routeBase={routeBase}
      onBackHub={backToPractice}
      onViewAllResults={viewAllResults}
    />
  );
}
