import { useMemo } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  customTabBarBarHeight,
  customTabBarTotalHeight,
  type CustomTabBarCenter,
} from '@/src/components/CustomTabBar';

/** Shared screen + tab bar options for the floating glass portal nav layout. */
export function useCurvedTabBarOptions(opts?: {
  center?: CustomTabBarCenter;
  enabled?: boolean;
  sceneBackgroundColor?: string;
  tabBarColor?: string;
}) {
  const insets = useSafeAreaInsets();
  const enabled = opts?.enabled !== false;
  const barHeight = customTabBarBarHeight(insets.bottom);
  const contentInset = customTabBarTotalHeight(insets.bottom);

  const tabBarStyle = useMemo(
    () =>
      enabled
        ? {
            position: 'absolute' as const,
            left: 0,
            right: 0,
            bottom: 0,
            height: contentInset,
            backgroundColor: 'transparent',
            borderTopWidth: 0,
            borderTopColor: 'transparent',
            paddingTop: 0,
            paddingBottom: 0,
            marginTop: 0,
            elevation: 0,
            shadowOpacity: 0,
            shadowRadius: 0,
          }
        : undefined,
    [contentInset, enabled],
  );

  return useMemo(
    () => ({
      enabled,
      barHeight,
      contentInset,
      /** Disable RN safe-area padding on the tab bar — CustomTabBar handles insets. */
      safeAreaInsets: { top: 0, right: 0, bottom: 0, left: 0 },
      screenOptions: {
        headerShown: false as const,
        tabBarShowLabel: false,
        tabBarStyle,
        tabBarActiveTintColor: enabled ? '#B8973A' : undefined,
        tabBarInactiveTintColor: enabled ? '#6B7280' : undefined,
        tabBarLabelStyle: enabled
          ? { fontSize: 10, fontWeight: '600' as const }
          : undefined,
        sceneStyle: enabled
          ? {
              backgroundColor: opts?.sceneBackgroundColor,
            }
          : undefined,
      },
      center: opts?.center ?? 'abacus',
    }),
    [barHeight, contentInset, enabled, opts?.center, opts?.sceneBackgroundColor, tabBarStyle],
  );
}

export function useCurvedTabBarContentInset(enabled = true): number {
  const insets = useSafeAreaInsets();
  if (!enabled) return 0;
  return customTabBarTotalHeight(insets.bottom);
}
