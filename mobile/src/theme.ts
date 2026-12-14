/**
 * Theme bridge - maps classical Viswam OTT tokens to legacy `colors` API.
 */
import { Colors } from '@/constants/Colors';
import { spacing, layout } from '@/src/design-system/tokens/spacing';
import { radius } from '@/src/design-system/tokens/radius';

export { spacing, layout, radius };

export const colors = {
  navy: Colors.primary,
  navyLight: '#254A73',
  emerald: Colors.success,
  emeraldDark: '#165C3D',
  gold: Colors.accent,
  bg: Colors.background,
  bgGradientTop: Colors.surfaceSubtle,
  bgDark: Colors.background,
  surface: Colors.surface,
  surfaceMint: Colors.accentLight,
  fieldDark: Colors.surface,
  fieldBorder: Colors.border,
  surfaceLight: Colors.surfaceSubtle,
  text: Colors.text,
  textMuted: Colors.muted,
  textSecondary: Colors.textSecondary,
  border: Colors.border,
  borderMint: Colors.border,
  danger: Colors.error,
  white: Colors.surface,
  abacus: {
    pageBg: Colors.background,
    panelAbacus: Colors.surfaceSubtle,
    panelQuestion: Colors.surface,
    border: Colors.border,
    borderLight: Colors.border,
    frame: Colors.text,
    frameBorder: Colors.text,
    rod: Colors.textSecondary,
    heavenBead: '#f97316',
    earthBead: '#38bdf8',
    earthBeadLight: '#7dd3fc',
    valueBox: Colors.surfaceSubtle,
    highlight: Colors.accentLight,
    accent: Colors.accent,
    accentDark: '#8B732E',
  },
} as const;
