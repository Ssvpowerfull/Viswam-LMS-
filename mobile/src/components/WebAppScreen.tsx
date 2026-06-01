import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LmsWebView, type LmsWebViewProps } from '@/src/components/LmsWebView';
import { colors, spacing } from '@/src/theme';

type Props = LmsWebViewProps & {
  showBack?: boolean;
};

/** Full-screen web client with optional native back button. */
export function WebAppScreen({ showBack = true, ...webProps }: Props) {
  const router = useRouter();

  return (
    <View style={styles.root}>
      {showBack ? (
        <Pressable onPress={() => router.back()} style={styles.back} hitSlop={8}>
          <Ionicons name="arrow-back" size={20} color={colors.emerald} />
          <Text style={styles.backText}>Back</Text>
        </Pressable>
      ) : null}
      <View style={styles.webWrap}>
        <LmsWebView {...webProps} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  back: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  backText: { color: colors.emerald, fontWeight: '700', fontSize: 15 },
  webWrap: { flex: 1 },
});
