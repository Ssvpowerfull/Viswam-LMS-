import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { loadErrorParts } from '@/src/lib/http-error';

/** Shown instead of an empty state when data failed to load, so an outage never looks like "No … yet". */
export function LoadErrorView({
  message = 'Could not load this. Check your connection and try again.',
  onRetry,
}: {
  message?: string;
  onRetry?: () => void;
}) {
  const { isDark } = useAppAppearance();
  const { title, hint } = loadErrorParts(message);
  const titleColor = isDark ? '#f1f5f9' : '#1f2937';
  const hintColor = isDark ? '#cbd5e1' : '#4b5563';
  return (
    <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.box}>
      <Text style={[styles.title, { color: titleColor }]}>{title}</Text>
      <Text style={[styles.hint, { color: hintColor }]}>{hint}</Text>
      {onRetry ? (
        <Pressable
          accessibilityRole="button"
          onPress={onRetry}
          style={[styles.retry, { borderColor: isDark ? '#475569' : '#d1d5db', backgroundColor: isDark ? '#1e293b' : '#ffffff' }]}
          hitSlop={8}
        >
          <Text style={[styles.retryText, { color: titleColor }]}>Retry</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignItems: 'center', paddingVertical: 40, paddingHorizontal: 16 },
  title: { fontSize: 20, fontWeight: '700', textAlign: 'center', marginBottom: 10 },
  hint: { fontSize: 15, lineHeight: 21, textAlign: 'center', marginBottom: 16 },
  retry: { borderWidth: 1, borderRadius: 8, paddingHorizontal: 18, paddingVertical: 8, minHeight: 40, justifyContent: 'center' },
  retryText: { fontSize: 14, fontWeight: '600' },
});
