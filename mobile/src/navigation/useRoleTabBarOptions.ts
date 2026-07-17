import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';
import { useAppAppearance } from '@/src/theme/useAppAppearance';
import { useAuth } from '@/src/lib/auth';
import { hasAbacusAccess, isLmsAbacusEmbed, isStandaloneAbacusPortal } from '@/src/lib/product-access';
import { customTabBarTotalHeight, type CustomTabBarCenter } from '@/src/components/CustomTabBar';
import { TvRoleTabBar, tvTabBarBottomInset } from '@/src/navigation/TvRoleTabBar';

/** Shared floating glass tab bar options for student / role LMS shells. */
export function useRoleTabBarOptions() {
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

  return useMemo(
    () => ({
      useCurvedBar: useGlassBar,
      useGlassBar,
      curvedHeight: contentInset,
      center,
      safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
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
        },
        tabBarIconStyle: isWideLayout ? { marginBottom: 2 } : undefined,
        sceneStyle: { backgroundColor: colors.bg },
      },
      tvTabBar: isTv ? TvRoleTabBar : undefined,
    }),
    [
      center,
      colors.accent,
      colors.bg,
      colors.textMuted,
      contentInset,
      isTv,
      isWideLayout,
      useGlassBar,
    ],
  );
}

/** Bottom inset for scroll content when a bottom tab bar is visible. */
export function useTabBarBottomInset(): number {
  const insets = useSafeAreaInsets();
  const { isTv } = useDeviceFormFactor();
  if (isTv) return tvTabBarBottomInset(insets.bottom);
  return customTabBarTotalHeight(insets.bottom);
}
