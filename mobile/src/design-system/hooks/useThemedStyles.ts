import { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import type { DesignTheme } from '../theme/types';

export function useThemedStyles<T extends StyleSheet.NamedStyles<T>>(
  factory: (theme: DesignTheme) => T,
): T {
  const { theme } = useTheme();
  return useMemo(() => StyleSheet.create(factory(theme)), [theme, factory]);
}
