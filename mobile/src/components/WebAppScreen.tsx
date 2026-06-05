import { StyleSheet, View } from 'react-native';
import { useRouter } from 'expo-router';
import type { Href } from 'expo-router';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LmsWebView, type LmsWebViewProps } from '@/src/components/LmsWebView';
import { SuperAdminBackBar } from '@/src/components/super-admin/SuperAdminBackBar';
import { goBackOrSuperAdminHome } from '@/src/lib/super-admin-back';
import { colors } from '@/src/theme';

type Props = LmsWebViewProps & {
  showBack?: boolean;
  /** Route when stack has no history (e.g. `/super-admin/schools`). */
  backFallbackHref?: Href;
};

/** Full-screen web client with optional native back button. */
export function WebAppScreen({
  showBack = true,
  backFallbackHref = '/super-admin/(tabs)',
  ...webProps
}: Props) {
  const router = useRouter();

  const goBack = () => {
    goBackOrSuperAdminHome(router, backFallbackHref);
  };

  return (
    <SafeAreaView style={styles.root} edges={['bottom']}>
      {showBack ? <SuperAdminBackBar onPress={goBack} /> : null}
      <View style={styles.webWrap}>
        <LmsWebView {...webProps} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  webWrap: { flex: 1 },
});
