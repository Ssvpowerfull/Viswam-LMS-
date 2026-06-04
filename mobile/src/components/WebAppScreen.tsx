import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LmsWebView, type LmsWebViewProps } from '@/src/components/LmsWebView';
import { colors, spacing } from '@/src/theme';

type Props = LmsWebViewProps & {
  showBack?: boolean;
  /** Route when stack has no history (e.g. `/super-admin/schools`). */
  backFallbackHref?: string;
};

/** Full-screen web client with optional native back button. */
export function WebAppScreen({
  showBack = true,
  backFallbackHref = '/super-admin/schools',
  ...webProps
}: Props) {
  const router = useRouter();

  const goBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }
    router.replace(backFallbackHref as '/super-admin/schools');
  };

  return (
    <SafeAreaView style={styles.root} edges={['top', 'left', 'right']}>
      {showBack ? (
        <Pressable
          onPress={goBack}
          style={styles.back}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={22} color={colors.navy} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
      ) : null}
      <View style={styles.webWrap}>
        <LmsWebView {...webProps} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    zIndex: 20,
    elevation: 8,
  },
  backText: { color: colors.navy, fontWeight: '700', fontSize: 15 },
  webWrap: { flex: 1 },
});
