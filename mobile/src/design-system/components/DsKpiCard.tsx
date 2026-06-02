import { useMemo } from 'react';
import { View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { useTheme } from '../theme/ThemeProvider';
import { DsGlassPanel } from './DsGlassPanel';
import { DsText } from './DsText';

type Tone = 'primary' | 'success' | 'accent' | 'neutral';

type Props = {
  label: string;
  value: string | number;
  hint?: string;
  icon: keyof typeof Ionicons.glyphMap;
  tone?: Tone;
  trend?: { value: string; positive?: boolean };
};

export function DsKpiCard({ label, value, hint, icon, tone = 'primary', trend }: Props) {
  const { theme } = useTheme();
  const iconColors = useMemo(() => {
    const c = theme.colors;
    const tones: Record<Tone, { bg: string; fg: string }> = {
      primary: { bg: c.primaryMuted, fg: c.primary },
      success: { bg: c.successMuted, fg: c.success },
      accent: { bg: c.accentMuted, fg: c.accent },
      neutral: { bg: c.backgroundSecondary, fg: c.textSecondary },
    };
    return tones[tone];
  }, [theme, tone]);

  const styles = useThemedStyles((t) => ({
    row: { flexDirection: 'row' as const, justifyContent: 'space-between' as const, alignItems: 'flex-start' as const },
    iconWrap: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: iconColors.bg,
    },
    trendUp: { color: t.colors.success, marginTop: 6, fontSize: 12, fontWeight: '600' as const },
    trendDown: { color: t.colors.danger, marginTop: 6, fontSize: 12, fontWeight: '600' as const },
  }));

  return (
    <DsGlassPanel style={{ flex: 1, minWidth: 150 }}>
      <View style={styles.row}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <DsText variant="label" color="muted">
            {label}
          </DsText>
          <DsText variant="h2" style={{ marginTop: 6 }}>
            {String(value)}
          </DsText>
          {hint ? (
            <DsText variant="caption" color="muted" style={{ marginTop: 4 }}>
              {hint}
            </DsText>
          ) : null}
          {trend ? (
            <DsText style={trend.positive ? styles.trendUp : styles.trendDown}>
              {trend.value}
            </DsText>
          ) : null}
        </View>
        <View style={styles.iconWrap}>
          <Ionicons name={icon} size={22} color={iconColors.fg} />
        </View>
      </View>
    </DsGlassPanel>
  );
}