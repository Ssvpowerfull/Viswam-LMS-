import { Platform, type ViewStyle } from 'react-native';
import { colors } from '@/src/theme';

export const TEACHER_TAB_ICON_SIZE = 22;

export function teacherTabBarBottomInset(safeBottom: number): number {
  return Math.max(safeBottom, Platform.OS === 'ios' ? 8 : 6);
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

  return {
    backgroundColor: colors.surface,
    borderTopColor: colors.border,
    height: 56 + tabBarBottom,
    paddingBottom: tabBarBottom,
    paddingTop: 6,
    display: 'flex',
  };
}
