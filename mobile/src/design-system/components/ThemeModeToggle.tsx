import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsPressable } from './DsPressable';

type Props = { compact?: boolean };

export function ThemeModeToggle({ compact }: Props) {
  const { theme, toggleMode } = useTheme();
  const styles = useThemedStyles((t) => ({
    btn: {
      width: compact ? 44 : 52,
      height: 44,
      borderRadius: 14,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
    },
  }));

  return (
    <DsPressable
      accessibilityLabel={theme.isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onPress={toggleMode}
      style={styles.btn}
    >
      <Ionicons
        name={theme.isDark ? 'sunny' : 'moon'}
        size={20}
        color={theme.colors.primary}
      />
    </DsPressable>
  );
}
