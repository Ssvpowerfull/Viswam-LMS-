import { useMemo } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useAuth } from '@/src/lib/auth';
import { hasAbacusAccess, isStandaloneAbacusPortal } from '@/src/lib/product-access';
import { useCurvedTabBarOptions } from '@/src/navigation/useCurvedTabBarOptions';
import { TvRoleTabBar, tvTabBarBottomInset } from '@/src/navigation/TvRoleTabBar';

export function useStreamingTabBarOptions() {
  const insets = useSafeAreaInsets();
  const { isWideLayout, isTv } = useDeviceFormFactor();
  const { colors } = useAppAppearance();
  const { user } = useAuth();
  const standaloneAbacus = isStandaloneAbacusPortal(user);
  const useCurvedBar = standaloneAbacus && hasAbacusAccess(user) && !isTv;

  const curved = useCurvedTabBarOptions({
    center: 'abacus',
    enabled: useCurvedBar,
    sceneBackgroundColor: colors.bg,
    tabBarColor: colors.tabBar,
  });

  const bottomPad = Math.max(insets.bottom, Platform.OS === 'ios' ? 8 : 6);
  const tabHeight = isWideLayout ? 64 : 56;
  const flatTabBarHeight = tabHeight + bottomPad;

  const flatTabBarStyle = useMemo(
    () => ({
      backgroundColor: colors.tabBar,
      borderTopColor: colors.tabBarBorder,
      borderTopWidth: 1,
      height: flatTabBarHeight,
      paddingBottom: bottomPad,
      paddingTop: isWideLayout ? 8 : 6,
      elevation: 0,
      shadowOpacity: 0,
    }),
    [bottomPad, colors.tabBar, colors.tabBarBorder, flatTabBarHeight, isWideLayout],
  );

  const tabBarBottomInset = isTv
    ? tvTabBarBottomInset(insets.bottom)
    : useCurvedBar
      ? curved.contentInset
      : flatTabBarHeight;

  return useMemo(
    () => ({
      useCurvedBar,
      curvedHeight: curved.contentInset,
      center: curved.center,
      safeAreaInsets: curved.safeAreaInsets,
      tvTabBar: isTv ? TvRoleTabBar : undefined,
      tabBarBottomInset,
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
        tabBarActiveTintColor: useCurvedBar ? '#F5C96A' : colors.accent,
        tabBarInactiveTintColor: useCurvedBar ? '#AAAAAA' : colors.textMuted,
        tabBarLabelStyle: {
          fontSize: useCurvedBar ? 11 : isWideLayout ? 13 : 11,
          fontWeight: '600' as const,
          letterSpacing: 0,
        },
        tabBarAllowFontScaling: false,
        tabBarIconStyle: isWideLayout ? { marginBottom: 2 } : undefined,
        sceneStyle: useCurvedBar
          ? { ...curved.screenOptions.sceneStyle, backgroundColor: colors.bg }
          : { backgroundColor: colors.bg },
      },
    }),
    [
      colors.accent,
      colors.bg,
      colors.textMuted,
      curved,
      flatTabBarStyle,
      isTv,
      isWideLayout,
      tabBarBottomInset,
      useCurvedBar,
    ],
  );
}
