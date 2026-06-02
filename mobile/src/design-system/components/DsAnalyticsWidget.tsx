import { View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsCard } from './DsCard';
import { DsText } from './DsText';

type Bar = { label: string; value: number };

type Props = {
  title: string;
  subtitle?: string;
  bars: Bar[];
  maxValue?: number;
};

export function DsAnalyticsWidget({ title, subtitle, bars, maxValue }: Props) {
  const max = maxValue ?? Math.max(...bars.map((b) => b.value), 1);
  const styles = useThemedStyles((t) => ({
    chart: { flexDirection: 'row' as const, alignItems: 'flex-end' as const, gap: 10, height: 120, marginTop: 16 },
    barWrap: { flex: 1, alignItems: 'center' as const },
    bar: { width: '100%' as const, borderRadius: 8, minHeight: 4 },
    barLabel: { marginTop: 8, textAlign: 'center' as const },
  }));

  const { theme } = useTheme();
  const palette = theme.colors.chart;

  return (
    <DsCard elevated>
      <DsText variant="h3">{title}</DsText>
      {subtitle ? (
        <DsText variant="caption" color="muted" style={{ marginTop: 4 }}>
          {subtitle}
        </DsText>
      ) : null}
      <View style={styles.chart}>
        {bars.map((b, i) => {
          const h = Math.max(8, (b.value / max) * 100);
          const color = palette[i % palette.length];
          return (
            <View key={b.label} style={styles.barWrap}>
              <View
                style={[
                  styles.bar,
                  { height: h, backgroundColor: color, maxWidth: 48 },
                ]}
                accessibilityLabel={`${b.label} ${b.value}`}
              />
              <DsText variant="caption" color="muted" style={styles.barLabel} numberOfLines={1}>
                {b.label}
              </DsText>
            </View>
          );
        })}
      </View>
    </DsCard>
  );
}
