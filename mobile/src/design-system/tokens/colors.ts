/** Viswam OTT — classical light palette (design-system + legacy bridge). */

export const brand = {
  navy: '#1A3557',
  gold: '#B8973A',
  green: '#1E7B52',
  ivory: '#F8F6F1',
} as const;

export const lightPalette = {
  mode: 'light' as const,
  background: '#F8F6F1',
  backgroundSecondary: '#F2EFE8',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceGlass: 'rgba(255,255,255,0.92)',
  surfaceGlassBorder: '#E0D9CE',
  primary: '#1A3557',
  primaryMuted: 'rgba(26, 53, 87, 0.08)',
  primaryForeground: '#FFFFFF',
  success: '#1E7B52',
  successMuted: '#EDF7F2',
  successForeground: '#FFFFFF',
  accent: '#B8973A',
  accentMuted: '#F5EDDA',
  accentForeground: '#1A1A1A',
  danger: '#C0392B',
  dangerMuted: '#FDF0EE',
  warning: '#B8973A',
  info: '#1A3557',
  text: '#1A1A1A',
  textSecondary: '#5C5A54',
  textMuted: '#9E9890',
  textInverse: '#FFFFFF',
  border: '#E0D9CE',
  borderStrong: '#C8BFB0',
  overlay: 'rgba(26, 53, 87, 0.08)',
  focusRing: 'rgba(26, 53, 87, 0.35)',
  chart: ['#1A3557', '#1E7B52', '#B8973A', '#5C5A54', '#9E9890'],
  sidebar: '#FFFFFF',
  sidebarActive: 'rgba(26, 53, 87, 0.08)',
  tabBar: '#FFFFFF',
  inputBg: '#FFFFFF',
  inputBorder: '#E0D9CE',
  shadow: '#1A3557',
};

export const darkPalette: ColorPalette = {
  mode: 'dark',
  background: '#1E2433',
  backgroundSecondary: '#252B3A',
  surface: '#2A3142',
  surfaceElevated: '#323A4D',
  surfaceGlass: 'rgba(42, 49, 66, 0.94)',
  surfaceGlassBorder: 'rgba(255, 255, 255, 0.12)',
  primary: '#5B8FD4',
  primaryMuted: 'rgba(91, 143, 212, 0.16)',
  primaryForeground: '#FFFFFF',
  success: '#34D399',
  successMuted: 'rgba(52, 211, 153, 0.14)',
  successForeground: '#052E1A',
  accent: '#D4AF5A',
  accentMuted: 'rgba(212, 175, 90, 0.14)',
  accentForeground: '#1A2332',
  danger: '#F87171',
  dangerMuted: 'rgba(248, 113, 113, 0.14)',
  warning: '#D4AF5A',
  info: '#5B8FD4',
  text: '#F4F5F7',
  textSecondary: '#D1D5DE',
  textMuted: '#A8B0C0',
  textInverse: '#1A2332',
  border: 'rgba(255, 255, 255, 0.14)',
  borderStrong: 'rgba(255, 255, 255, 0.22)',
  overlay: 'rgba(0, 0, 0, 0.45)',
  focusRing: 'rgba(212, 175, 90, 0.45)',
  chart: ['#5B8FD4', '#34D399', '#D4AF5A', '#A8B0C0', '#6B7280'],
  sidebar: '#252B3A',
  sidebarActive: 'rgba(212, 175, 90, 0.12)',
  tabBar: '#252B3A',
  inputBg: 'rgba(255, 255, 255, 0.08)',
  inputBorder: 'rgba(255, 255, 255, 0.14)',
  shadow: '#000000',
};

/** Shared semantic palette shape (light & dark satisfy this). */
export type ColorPalette = {
  mode: 'light' | 'dark';
  background: string;
  backgroundSecondary: string;
  surface: string;
  surfaceElevated: string;
  surfaceGlass: string;
  surfaceGlassBorder: string;
  primary: string;
  primaryMuted: string;
  primaryForeground: string;
  success: string;
  successMuted: string;
  successForeground: string;
  accent: string;
  accentMuted: string;
  accentForeground: string;
  danger: string;
  dangerMuted: string;
  warning: string;
  info: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  textInverse: string;
  border: string;
  borderStrong: string;
  overlay: string;
  focusRing: string;
  chart: readonly string[];
  sidebar: string;
  sidebarActive: string;
  tabBar: string;
  inputBg: string;
  inputBorder: string;
  shadow: string;
};

export type ThemeMode = 'light' | 'dark' | 'system';
