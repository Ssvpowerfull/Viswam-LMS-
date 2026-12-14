import { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/src/theme';
import { useAppAppearance } from '@/src/theme/useAppAppearance';

function formatCountdown(totalSeconds: number) {
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

export function DailyDoseCountdown({ secondsUntilNext = 0 }: { secondsUntilNext?: number }) {
  const { colors: theme } = useAppAppearance();
  const [left, setLeft] = useState(secondsUntilNext);

  useEffect(() => setLeft(secondsUntilNext), [secondsUntilNext]);
  useEffect(() => {
    if (left <= 0) return;
    const id = setInterval(() => setLeft((v) => Math.max(0, v - 1)), 1000);
    return () => clearInterval(id);
  }, [left > 0]);

  return (
    <View style={[styles.box, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View style={styles.icon}>
        <Ionicons name="time-outline" size={17} color={colors.emeraldDark} />
      </View>
      <View style={styles.copy}>
        <Text style={styles.label}>NEXT DAILY EDITION</Text>
        <Text style={[styles.text, { color: theme.text }]}>
          {/* server 0 means nothing is scheduled, not "preparing" (HUI-038) */}
          {left > 0
            ? formatCountdown(left)
            : secondsUntilNext > 0
              ? 'Preparing the next rotation…'
              : 'No next edition scheduled yet'}
        </Text>
      </View>
      <View style={styles.liveDot} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: 17,
    padding: 11,
    marginTop: 8,
  },
  icon: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(16,185,129,0.1)',
  },
  copy: { flex: 1 },
  label: { color: colors.emeraldDark, fontSize: 7.5, fontWeight: '900', letterSpacing: 1 },
  text: { fontSize: 13, fontWeight: '800', marginTop: 3 },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.emerald },
});
