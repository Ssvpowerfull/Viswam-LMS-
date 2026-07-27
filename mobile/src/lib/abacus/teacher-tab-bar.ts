import { Platform, type ViewStyle } from 'react-native';
import {
  CUSTOM_TAB_BAR_FLOAT_GAP,
  CUSTOM_TAB_BAR_NAV_HEIGHT,
  customTabBarTotalHeight,
} from '@/src/components/CustomTabBar';

export const TEACHER_TAB_ICON_SIZE = 22;

export function teacherTabBarBottomInset(safeBottom: number): number {
  return customTabBarTotalHeight(safeBottom);
}

export type TeacherTabBarMode = 'default' | 'hidden';

/** Hides tab bar on Tool - `display:none` alone fails on Android. */
export function teacherTabBarStyle(
  tabBarBottom: number,
  mode: TeacherTabBarMode = 'default',
): ViewStyle {
  if (mode === 'hidden') {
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

  // Match floating glass tab bar container so CustomTabBar can theme light/dark.
  const contentInset = Math.max(
    tabBarBottom,
    CUSTOM_TAB_BAR_NAV_HEIGHT + CUSTOM_TAB_BAR_FLOAT_GAP + 8,
  );
  return {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: contentInset,
    backgroundColor: 'transparent',
    borderTopWidth: 0,
    elevation: 0,
    shadowOpacity: 0,
    display: 'flex',
  };
}
