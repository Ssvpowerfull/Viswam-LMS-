import { useLayoutEffect, useRef } from 'react';
import { Platform, type ViewStyle } from 'react-native';
import { useNavigation } from 'expo-router';
import { useRoleTabBarOptions } from '@/src/navigation/useRoleTabBarOptions';

/** Hides bottom tabs — `display: none` alone is unreliable on Android. */
export function hiddenTabBarStyle(): ViewStyle {
  return {
    display: 'none',
    height: 0,
    minHeight: 0,
    maxHeight: 0,
    opacity: 0,
    overflow: 'hidden',
    paddingTop: 0,
    paddingBottom: 0,
    marginTop: 0,
    marginBottom: 0,
    borderTopWidth: 0,
    borderTopColor: 'transparent',
    elevation: 0,
    ...(Platform.OS === 'android'
      ? { position: 'absolute', bottom: -120, left: 0, right: 0 }
      : {}),
  };
}

/** Hide role bottom tab bar while `active` (default true). */
export function useHideRoleTabBar(active = true) {
  const navigation = useNavigation();
  const { screenOptions } = useRoleTabBarOptions();
  const visibleTabBarStyle = screenOptions.tabBarStyle;
  const visibleStyleRef = useRef(visibleTabBarStyle);
  visibleStyleRef.current = visibleTabBarStyle;

  useLayoutEffect(() => {
    if (!active) return;

    navigation.setOptions({ tabBarStyle: hiddenTabBarStyle() });

    return () => {
      navigation.setOptions({ tabBarStyle: visibleStyleRef.current });
    };
  }, [active, navigation]);
}
