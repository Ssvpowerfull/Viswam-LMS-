import { useMemo } from 'react';
import { useTheme } from '@/src/design-system';
import type { ThemePreference } from '@/src/design-system/theme/types';
import { getAppAppearanceColors, type AppAppearanceColors } from '@/src/theme/app-appearance';

export type AppAppearance = {
  isDark: boolean;
  colors: AppAppearanceColors;
  preference: ThemePreference;
  setPreference: (pref: ThemePreference) => void;
  ready: boolean;
};

export function useAppAppearance(): AppAppearance {
  const { theme, preference, setPreference, ready } = useTheme();
  const colors = useMemo(() => getAppAppearanceColors(theme.isDark), [theme.isDark]);
  return useMemo(
    () => ({ isDark: theme.isDark, colors, preference, setPreference, ready }),
    [theme.isDark, colors, preference, setPreference, ready],
  );
}
