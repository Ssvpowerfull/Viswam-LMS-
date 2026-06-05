import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LmsWebView } from '@/src/components/LmsWebView';
import { resolveSuperAdminWebModule } from '@/src/lib/web-routes';
import type { SuperAdminOttTab } from '@/src/lib/super-admin-navigation';
import { goBackOrSuperAdminHome } from '@/src/lib/super-admin-back';
import { DsText } from '@/src/design-system';
import { layout, spacing } from '@/src/design-system/tokens/spacing';
import { Colors } from '@/constants/Colors';

type Props = {
  viewKey: string;
  restoreView: string;
  ottTab?: SuperAdminOttTab;
  title: string;
  showBack?: boolean;
};

/** Full-screen web super-admin section with native header chrome. */
export function SuperAdminWebModule({
  viewKey,
  restoreView,
  ottTab,
  title,
  showBack = false,
}: Props) {
  const router = useRouter();
  const mod = useMemo(() => resolveSuperAdminWebModule(viewKey), [viewKey]);

  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      {showBack ? (
        <View style={styles.topBar}>
          <Pressable
            onPress={() => goBackOrSuperAdminHome(router)}
            style={styles.backBtn}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Ionicons name="arrow-back" size={22} color={Colors.primary} />
            <DsText variant="label" style={styles.backLabel}>
              Back
            </DsText>
          </Pressable>
          <DsText variant="h3" style={styles.topTitle} numberOfLines={1}>
            {title}
          </DsText>
          <View style={styles.backSpacer} />
        </View>
      ) : null}
      <View style={styles.web}>
        <LmsWebView
          webPath={mod.webPath}
          superAdminRestoreView={restoreView || mod.restoreView}
          superAdminOttTab={ottTab}
        />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: layout.screenPadding,
    paddingVertical: spacing['2'],
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
    backgroundColor: Colors.surface,
    minHeight: 48,
    zIndex: 30,
    elevation: 8,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minWidth: 72,
    minHeight: 44,
    paddingRight: spacing['2'],
  },
  backLabel: {
    color: Colors.primary,
    fontWeight: '700',
  },
  topTitle: {
    flex: 1,
    textAlign: 'center',
    fontWeight: '700',
    color: Colors.text,
  },
  backSpacer: {
    minWidth: 72,
  },
  web: { flex: 1 },
});
