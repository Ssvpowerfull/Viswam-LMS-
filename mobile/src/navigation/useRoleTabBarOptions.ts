import { useMemo } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/src/design-system';

/** Shared Expo tab bar styling — visible above home indicator, theme-aware. */
export function useRoleTabBarOptions() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, Platform.OS === 'ios' ? 8 : 6);

  const tabBarStyle = useMemo(
    () => ({
      backgroundColor: theme.colors.tabBar,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      height: 56 + bottomPad,
      paddingBottom: bottomPad,
      paddingTop: 6,
      elevation: 8,
      shadowColor: theme.colors.shadow,
      shadowOpacity: 0.12,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: -2 },
    }),
    [
      bottomPad,
      theme.colors.border,
      theme.colors.shadow,
      theme.colors.tabBar,
    ],
  );

  return useMemo(
    () => ({
      headerShown: false as const,
      tabBarStyle,
      tabBarActiveTintColor: theme.colors.primary,
      tabBarInactiveTintColor: theme.colors.textMuted,
      tabBarLabelStyle: { fontSize: 11, fontWeight: '600' as const },
    }),
    [tabBarStyle, theme.colors.primary, theme.colors.textMuted],
  );
}
