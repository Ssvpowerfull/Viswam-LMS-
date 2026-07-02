import { useMemo } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useTheme } from '@/src/design-system';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { useAuth } from '@/src/lib/auth';
import { hasAbacusAccess, isStandaloneAbacusPortal } from '@/src/lib/product-access';
import { customTabBarTotalHeight } from '@/src/components/CustomTabBar';
import { useCurvedTabBarOptions } from '@/src/navigation/useCurvedTabBarOptions';
import { TvRoleTabBar, tvTabBarBottomInset } from '@/src/navigation/TvRoleTabBar';

export function useRoleTabBarOptions() {
  const { theme } = useTheme();
  const insets = useSafeAreaInsets();
  const { isWideLayout, isTv } = useDeviceFormFactor();
  const { user } = useAuth();
  const standaloneAbacus = isStandaloneAbacusPortal(user);
  const useCurvedBar = standaloneAbacus && hasAbacusAccess(user) && !isTv;

  const curved = useCurvedTabBarOptions({
    center: 'abacus',
    enabled: useCurvedBar,
    sceneBackgroundColor: theme.colors.background,
    tabBarColor: theme.colors.tabBar,
  });

  const bottomPad = Math.max(insets.bottom, Platform.OS === 'ios' ? 8 : 6);
  const tabHeight = isWideLayout ? 64 : 56;

  const flatTabBarStyle = useMemo(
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
      useCurvedBar,
      curvedHeight: curved.contentInset,
      center: curved.center,
      safeAreaInsets: curved.safeAreaInsets,
      screenOptions: {
        ...curved.screenOptions,
        tabBarStyle: isTv
          ? {
              backgroundColor: '#0B1F3A',
              borderTopWidth: 0,
              elevation: 0,
              height: undefined,
            }
          : useCurvedBar
            ? curved.screenOptions.tabBarStyle
            : flatTabBarStyle,
        tabBarActiveTintColor: useCurvedBar ? '#F5C96A' : theme.colors.primary,
        tabBarInactiveTintColor: useCurvedBar ? '#AAAAAA' : theme.colors.textMuted,
        tabBarLabelStyle: {
          fontSize: useCurvedBar ? 10 : isWideLayout ? 12 : 11,
          fontWeight: '600' as const,
        },
        tabBarIconStyle: isWideLayout ? { marginBottom: 2 } : undefined,
        sceneStyle: useCurvedBar
          ? curved.screenOptions.sceneStyle
          : { backgroundColor: theme.colors.background },
      },
      tvTabBar: isTv ? TvRoleTabBar : undefined,
    }),
    [
      curved,
      flatTabBarStyle,
      isTv,
      isWideLayout,
      theme.colors.background,
      theme.colors.primary,
      theme.colors.textMuted,
      useCurvedBar,
    ],
  );
}

/** Bottom inset for scroll content when a bottom tab bar is visible. */
export function useTabBarBottomInset(): number {
  const insets = useSafeAreaInsets();
  const { user } = useAuth();
  const { isTv, isWideLayout } = useDeviceFormFactor();
  if (isTv) return tvTabBarBottomInset(insets.bottom);
  if (isStandaloneAbacusPortal(user) && hasAbacusAccess(user)) {
    return customTabBarTotalHeight(insets.bottom);
  }
  const bottomPad = Math.max(insets.bottom, Platform.OS === 'ios' ? 8 : 6);
  const tabHeight = isWideLayout ? 64 : 56;
  return tabHeight + bottomPad;
}
