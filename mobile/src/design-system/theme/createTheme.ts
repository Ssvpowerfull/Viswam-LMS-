import { darkPalette, lightPalette } from '../tokens/colors';
import { spacing, layout } from '../tokens/spacing';
import { radius } from '../tokens/radius';
import { textVariants, fontSize, fontWeight } from '../tokens/typography';
import { duration, pressScale } from '../tokens/motion';
import { createShadows } from '../tokens/shadows';
import type { DesignTheme } from './types';

export function createTheme(mode: 'light' | 'dark'): DesignTheme {
  const colors = mode === 'dark' ? darkPalette : lightPalette;
  return {
    mode,
    colors,
    shadows: createShadows(colors),
    spacing,
    layout,
    radius,
    typography: {
      variants: textVariants,
      fontSize,
      fontWeight,
    },
    motion: { duration, pressScale },
    isDark: mode === 'dark',
  };
}

export const lightTheme = createTheme('light');
export const darkTheme = createTheme('dark');
