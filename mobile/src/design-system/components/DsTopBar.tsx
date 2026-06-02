import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../theme/ThemeProvider';
import { useThemedStyles } from '../hooks/useThemedStyles';
import { DsPressable } from './DsPressable';
import { DsText } from './DsText';
import { ThemeModeToggle } from './ThemeModeToggle';

type Props = {
  title: string;
  subtitle?: string;
  onMenuPress?: () => void;
  onBackPress?: () => void;
  rightAction?: React.ReactNode;
  showThemeToggle?: boolean;
};

export function DsTopBar({
  title,
  subtitle,
  onMenuPress,
  onBackPress,
  rightAction,
  showThemeToggle = true,
}: Props) {
  const insets = useSafeAreaInsets();
  const { theme } = useTheme();
  const styles = useThemedStyles((t) => ({
    wrap: {
      paddingTop: insets.top + 8,
      paddingBottom: 12,
      paddingHorizontal: t.layout.screenPadding,
      backgroundColor: t.colors.background,
      borderBottomWidth: 1,
      borderBottomColor: t.colors.border,
    },
    row: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 12 },
    iconBtn: {
      width: 44,
      height: 44,
      borderRadius: 14,
      alignItems: 'center' as const,
      justifyContent: 'center' as const,
      backgroundColor: t.colors.surface,
      borderWidth: 1,
      borderColor: t.colors.border,
    },
    actions: { flexDirection: 'row' as const, alignItems: 'center' as const, gap: 8 },
  }));

  return (
    <View style={styles.wrap}>
      <View style={styles.row}>
        {onBackPress ? (
          <DsPressable accessibilityLabel="Go back" onPress={onBackPress} style={styles.iconBtn}>
            <Ionicons name="arrow-back" size={22} color={theme.colors.text} />
          </DsPressable>
        ) : onMenuPress ? (
          <DsPressable accessibilityLabel="Open menu" onPress={onMenuPress} style={styles.iconBtn}>
            <Ionicons name="menu" size={22} color={theme.colors.text} />
          </DsPressable>
        ) : (
          <View style={{ width: 44 }} />
        )}
        <View style={{ flex: 1 }}>
          <DsText variant="h3" numberOfLines={1}>
            {title}
          </DsText>
          {subtitle ? (
            <DsText variant="caption" color="muted" numberOfLines={1}>
              {subtitle}
            </DsText>
          ) : null}
        </View>
        <View style={styles.actions}>
          {rightAction}
          {showThemeToggle ? <ThemeModeToggle compact /> : null}
        </View>
      </View>
    </View>
  );
}
