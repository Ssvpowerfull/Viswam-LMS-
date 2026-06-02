import type { ColorPalette } from './colors';

export function createShadows(c: ColorPalette) {
  const base = c.shadow;
  return {
    none: {
      shadowColor: 'transparent',
      shadowOffset: { width: 0, height: 0 },
      shadowOpacity: 0,
      shadowRadius: 0,
      elevation: 0,
    },
    sm: {
      shadowColor: base,
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: c.mode === 'light' ? 0.06 : 0.35,
      shadowRadius: 8,
      elevation: 2,
    },
    md: {
      shadowColor: base,
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: c.mode === 'light' ? 0.08 : 0.4,
      shadowRadius: 24,
      elevation: 6,
    },
    lg: {
      shadowColor: base,
      shadowOffset: { width: 0, height: 16 },
      shadowOpacity: c.mode === 'light' ? 0.12 : 0.5,
      shadowRadius: 40,
      elevation: 12,
    },
    glowPrimary: {
      shadowColor: c.primary,
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.25,
      shadowRadius: 16,
      elevation: 4,
    },
  };
}

export type ShadowTokens = ReturnType<typeof createShadows>;
