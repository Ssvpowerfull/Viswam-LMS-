import { Platform } from 'react-native';

/** 10-foot UI scaling - use when Platform.isTV is true. */
export const TV = {
  focusColor: '#34d399',
  focusGlow: 'rgba(52, 211, 153, 0.55)',
  focusScale: 1.08,
  focusBorderWidth: 3,
  focusShadowRadius: 16,
  rowGap: 28,
  cardWidth: 220,
  cardHeight: 124,
  heroHeight: 280,
  fontScale: 1.35,
  buttonMinHeight: 56,
  inputMinHeight: 56,
  sectionTitleSize: 26,
  cardTitleSize: 17,
  spacing: 24,
  seekStepSeconds: 10,
} as const;

export function tvScale(value: number): number {
  return Platform.isTV ? Math.round(value * TV.fontScale) : value;
}

export function tvSpacing(value: number): number {
  return Platform.isTV ? Math.round(value * 1.4) : value;
}
