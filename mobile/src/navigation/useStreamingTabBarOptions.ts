import { useMemo } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useAuth } from '@/src/lib/auth';
import { hasAbacusAccess } from '@/src/lib/product-access';
import { useCurvedTabBarOptions } from '@/src/navigation/useCurvedTabBarOptions';

export function useStreamingTabBarOptions() {
  const insets = useSafeAreaInsets();
  const { isWideLayout } = useDeviceFormFactor();
  const { colors } = useAppAppearance();
  const { user } = useAuth();
  const useCurvedBar = hasAbacusAccess(user);

  const curved = useCurvedTabBarOptions({
    center: 'abacus',
    enabled: useCurvedBar,
    sceneBackgroundColor: colors.bg,
    tabBarColor: colors.tabBar,
  });

  const bottomPad = Math.max(insets.bottom, Platform.OS === 'ios' ? 8 : 6);
  const tabHeight = isWideLayout ? 64 : 56;

  const flatTabBarStyle = useMemo(
    () => ({
      backgroundColor: colors.tabBar,
      borderTopColor: colors.tabBarBorder,
      borderTopWidth: 1,
      height: tabHeight + bottomPad,
      paddingBottom: bottomPad,
      paddingTop: isWideLayout ? 8 : 6,
      elevation: 0,
      shadowOpacity: 0,
    }),
    [bottomPad, colors.tabBar, colors.tabBarBorder, isWideLayout, tabHeight],
  );

  return useMemo(
    () => ({
      useCurvedBar,
      curvedHeight: curved.contentInset,
      center: curved.center,
      safeAreaInsets: curved.safeAreaInsets,
      screenOptions: {
        ...curved.screenOptions,
        tabBarStyle: useCurvedBar ? curved.screenOptions.tabBarStyle : flatTabBarStyle,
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
    [colors.accent, colors.bg, colors.textMuted, curved, flatTabBarStyle, isWideLayout, useCurvedBar],
  );
}
