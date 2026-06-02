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

export const darkPalette = {
  ...lightPalette,
  mode: 'dark' as const,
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
