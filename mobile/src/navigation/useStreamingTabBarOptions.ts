import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useAuth } from '@/src/lib/auth';
import { hasAbacusAccess, isLmsAbacusEmbed, isStandaloneAbacusPortal } from '@/src/lib/product-access';
import { customTabBarTotalHeight, type CustomTabBarCenter } from '@/src/components/CustomTabBar';
import { TvRoleTabBar, tvTabBarBottomInset } from '@/src/navigation/TvRoleTabBar';

/** Shared floating glass tab bar options for admin / teacher LMS shells. */
export function useStreamingTabBarOptions() {
  const insets = useSafeAreaInsets();
  const { isWideLayout, isTv } = useDeviceFormFactor();
  const { colors } = useAppAppearance();
  const { user } = useAuth();
  const useGlassBar = !isTv;
  const center: CustomTabBarCenter =
    (isStandaloneAbacusPortal(user) || isLmsAbacusEmbed(user)) && hasAbacusAccess(user)
      ? 'abacus'
      : 'none';

  const contentInset = customTabBarTotalHeight(insets.bottom);
  const tabBarBottomInset = isTv ? tvTabBarBottomInset(insets.bottom) : contentInset;

  return useMemo(
    () => ({
      useCurvedBar: useGlassBar,
      useGlassBar,
      curvedHeight: contentInset,
      center,
      safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
      tvTabBar: isTv ? TvRoleTabBar : undefined,
      tabBarBottomInset,
      screenOptions: {
        headerShown: false as const,
        tabBarShowLabel: false,
        tabBarStyle: isTv
          ? {
              backgroundColor: '#0B1F3A',
              borderTopWidth: 0,
              elevation: 0,
              height: undefined,
            }
          : {
              position: 'absolute' as const,
              left: 0,
              right: 0,
              bottom: 0,
              height: contentInset,
              backgroundColor: 'transparent',
              borderTopWidth: 0,
              elevation: 0,
              shadowOpacity: 0,
            },
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: {
          fontSize: isWideLayout ? 12 : 10,
          fontWeight: '600' as const,
          letterSpacing: 0,
        },
        tabBarAllowFontScaling: false,
        tabBarIconStyle: isWideLayout ? { marginBottom: 2 } : undefined,
        sceneStyle: { backgroundColor: colors.bg },
      },
    }),
    [
      center,
      colors.accent,
      colors.bg,
      colors.textMuted,
      contentInset,
      isTv,
      isWideLayout,
      tabBarBottomInset,
      useGlassBar,
    ],
  );
}
