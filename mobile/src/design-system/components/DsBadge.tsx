import { useMemo } from 'react';
import { View } from 'react-native';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { useTheme } from '../theme/ThemeProvider';
import { DsText } from './DsText';

type Tone = 'primary' | 'success' | 'accent' | 'neutral' | 'danger';
type Fg = 'primary' | 'success' | 'accent' | 'danger' | 'secondary';

type Props = { children: string; tone?: Tone };

const FG_BY_TONE: Record<Tone, Fg> = {
  primary: 'primary',
  success: 'success',
  accent: 'accent',
  neutral: 'secondary',
  danger: 'danger',
};

export function DsBadge({ children, tone = 'primary' }: Props) {
  const { theme } = useTheme();
  const bg = useMemo(() => {
    const t = theme.colors;
    const map: Record<Tone, string> = {
      primary: t.primaryMuted,
      success: t.successMuted,
      accent: t.accentMuted,
      neutral: t.backgroundSecondary,
      danger: t.dangerMuted,
    };
    return map[tone];
  }, [theme, tone]);

  const styles = useThemedStyles((t) => ({
    wrap: {
      alignSelf: 'flex-start' as const,
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: t.radius.pill,
      backgroundColor: bg,
    },
  }));

  return (
    <View style={styles.wrap}>
      <DsText variant="caption" color={FG_BY_TONE[tone]} style={{ fontWeight: '600' }}>
        {children}
      </DsText>
    </View>
  );
}