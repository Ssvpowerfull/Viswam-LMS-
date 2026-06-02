import { useMemo } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { LmsWebView } from '@/src/components/LmsWebView';
import { resolveSuperAdminWebModule } from '@/src/lib/web-routes';
import type { SuperAdminOttTab } from '@/src/lib/super-admin-navigation';
import { DsText } from '@/src/design-system';
import { Colors } from '@/constants/Colors';

type Props = {
  viewKey: string;
  restoreView: string;
  ottTab?: SuperAdminOttTab;
  title: string;
  showBack?: boolean;
};

/** Full-screen web super-admin section (no native tab bar — opened from stack or tab). */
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
    <SafeAreaView style={[styles.root, { backgroundColor: Colors.background }]} edges={['top']}>
      <View style={[styles.topBar, { borderBottomColor: Colors.border, backgroundColor: Colors.surface }]}>
        {showBack ? (
          <Pressable onPress={() => router.back()} style={styles.backBtn} hitSlop={8}>
            <Ionicons name="chevron-back" size={22} color={Colors.primary} />
          </Pressable>
        ) : (
          <View style={styles.backPlaceholder} />
        )}
        <DsText variant="h3" style={styles.topTitle} numberOfLines={1}>
          {title}
        </DsText>
        <View style={styles.backPlaceholder} />
      </View>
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
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backPlaceholder: { width: 40 },
  topTitle: { flex: 1, textAlign: 'center' },
  web: { flex: 1 },
});
