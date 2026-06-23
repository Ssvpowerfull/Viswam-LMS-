import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  STREAMING_BG,
  STREAMING_BORDER,
  STREAMING_GOLD,
  STREAMING_TEXT_MUTED,
} from '@/src/theme/streaming';

type Props = {
  title: string;
  subtitle?: string;
  children: ReactNode;
};

/** Dark streaming shell for admin/teacher tab screens. */
export function StreamingRoleScreen({ title, subtitle, children }: Props) {
  return (
    <SafeAreaView style={styles.root} edges={['top']}>
      <View style={styles.header}>
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      <View style={styles.body}>{children}</View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: STREAMING_BG },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: STREAMING_BORDER,
  },
  title: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  subtitle: {
    marginTop: 4,
    color: STREAMING_TEXT_MUTED,
    fontSize: 13,
    lineHeight: 18,
  },
  body: { flex: 1 },
});

export { STREAMING_BG as streamingScreenBg };
