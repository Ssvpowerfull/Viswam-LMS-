import { useMemo } from 'react';

import { Platform } from 'react-native';

import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDeviceFormFactor } from '@/src/hooks/useDeviceFormFactor';

import { useAppAppearance } from '@/src/theme/useAppAppearance';



/** Premium tab bar for school admin & teacher — respects light/dark preference. */

export function useStreamingTabBarOptions() {

  const insets = useSafeAreaInsets();

  const { isWideLayout } = useDeviceFormFactor();

  const { colors } = useAppAppearance();

  const bottomPad = Math.max(insets.bottom, Platform.OS === 'ios' ? 8 : 6);

  const tabHeight = isWideLayout ? 64 : 56;



  const tabBarStyle = useMemo(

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

      headerShown: false as const,

      tabBarStyle,

      tabBarActiveTintColor: colors.accent,

      tabBarInactiveTintColor: colors.textMuted,

      tabBarLabelStyle: { fontSize: isWideLayout ? 12 : 11, fontWeight: '600' as const },

      tabBarIconStyle: isWideLayout ? { marginBottom: 2 } : undefined,

      sceneContainerStyle: { backgroundColor: colors.bg },

    }),

    [colors.accent, colors.bg, colors.textMuted, isWideLayout, tabBarStyle],

  );

}


