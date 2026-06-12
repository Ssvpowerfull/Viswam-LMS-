import { useMemo } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/src/design-system';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { TvRoleTabBar } from '@/src/navigation/TvRoleTabBar';

/** Shared Expo tab bar styling — visible above home indicator, theme-aware. */
export function useRoleTabBarOptions() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { isWideLayout, isTv } = useDeviceFormFactor();
  const bottomPad = Math.max(insets.bottom, Platform.OS === 'ios' ? 8 : 6);
  const tabHeight = isWideLayout ? 64 : 56;

  const tabBarStyle = useMemo(
    () => ({
      backgroundColor: theme.colors.tabBar,
      borderTopColor: theme.colors.border,
      borderTopWidth: 1,
      height: tabHeight + bottomPad,
      paddingBottom: bottomPad,
      paddingTop: isWideLayout ? 8 : 6,
      elevation: 8,
      shadowColor: theme.colors.shadow,
      shadowOpacity: 0.12,
      shadowRadius: 8,
      shadowOffset: { width: 0, height: -2 },
    }),
    [
      bottomPad,
      isWideLayout,
      tabHeight,
      theme.colors.border,
      theme.colors.shadow,
      theme.colors.tabBar,
    ],
  );

  return useMemo(
    () => ({
      headerShown: false as const,
      tabBar: isTv ? TvRoleTabBar : undefined,
      tabBarStyle: isTv
        ? {
            backgroundColor: '#0B1F3A',
            borderTopWidth: 0,
            elevation: 0,
            height: undefined,
          }
        : tabBarStyle,
      tabBarActiveTintColor: theme.colors.primary,
      tabBarInactiveTintColor: theme.colors.textMuted,
      tabBarLabelStyle: { fontSize: isWideLayout ? 12 : 11, fontWeight: '600' as const },
      tabBarIconStyle: isWideLayout ? { marginBottom: 2 } : undefined,
    }),
    [isTv, isWideLayout, tabBarStyle, theme.colors.primary, theme.colors.textMuted],
  );
}
