import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors, radius, spacing } from '@/src/theme';

function formatCountdown(totalSeconds: number) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function DailyDoseCountdown({ secondsUntilNext = 0 }: { secondsUntilNext?: number }) {
  const [left, setLeft] = useState(secondsUntilNext);

  useEffect(() => setLeft(secondsUntilNext), [secondsUntilNext]);
  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [left > 0]);

  return (
    <View style={styles.box}>
      <Ionicons name="time-outline" size={16} color={colors.emeraldDark} />
      <Text style={styles.text}>
        {left > 0 ? (
          <>
            Next in <Text style={styles.strong}>{formatCountdown(left)}</Text>
          </>
        ) : (
          'Next rotation loading…'
        )}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radius.lg,
    paddingHorizontal: spacing.md,
    paddingVertical: 10,
    backgroundColor: colors.surfaceMint,
    marginTop: spacing.sm,
  },
  text: { fontSize: 12, color: colors.textMuted, fontWeight: '600' },
  strong: { color: colors.emeraldDark, fontWeight: '800' },
});
