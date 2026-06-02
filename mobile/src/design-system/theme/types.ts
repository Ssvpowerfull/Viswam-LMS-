import type { ColorPalette, ThemeMode } from '../tokens/colors';
import type { ShadowTokens } from '../tokens/shadows';
import type { spacing, layout } from '../tokens/spacing';
import type { radius } from '../tokens/radius';
import type { textVariants, fontSize, fontWeight } from '../tokens/typography';
import type { duration, pressScale } from '../tokens/motion';

export type DesignTheme = {
  mode: 'light' | 'dark';
  colors: ColorPalette;
  shadows: ShadowTokens;
  spacing: typeof spacing;
  layout: typeof layout;
  radius: typeof radius;
  typography: {
    variants: typeof textVariants;
    fontSize: typeof fontSize;
    fontWeight: typeof fontWeight;
  };
  motion: {
    duration: typeof duration;
    pressScale: typeof pressScale;
  };
  isDark: boolean;
};

export type ThemePreference = ThemeMode;
