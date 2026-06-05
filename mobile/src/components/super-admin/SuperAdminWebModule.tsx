import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import { LmsWebView } from '@/src/components/LmsWebView';
import { SuperAdminBackBar } from '@/src/components/super-admin/SuperAdminBackBar';
import { resolveSuperAdminWebModule } from '@/src/lib/web-routes';
import type { SuperAdminOttTab } from '@/src/lib/super-admin-navigation';
import { goBackOrSuperAdminHome } from '@/src/lib/super-admin-back';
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
  showBack = false,
}: Props) {
  const router = useRouter();
  const mod = useMemo(() => resolveSuperAdminWebModule(viewKey), [viewKey]);

  return (
    <View style={styles.root}>
      {showBack ? (
        <SuperAdminBackBar onPress={() => goBackOrSuperAdminHome(router)} />
      ) : null}
      <View style={styles.web}>
        <LmsWebView
          webPath={mod.webPath}
          superAdminRestoreView={restoreView || mod.restoreView}
          superAdminOttTab={ottTab}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  web: { flex: 1 },
});
