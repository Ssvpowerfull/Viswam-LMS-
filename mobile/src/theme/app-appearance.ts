/** Premium app shell colors — readable light & soft dark (not pure black). */

export type AppAppearanceColors = {
  bg: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentMuted: string;
  accentOnAccent: string;
  primary: string;
  danger: string;
  inputBg: string;
  inputBorder: string;
  tabBar: string;
  tabBarBorder: string;
  chipBg: string;
  chipActiveBg: string;
  chipActiveBorder: string;
  chipActiveText: string;
  refineGradient: [string, string, string];
  statsStripBg: string;
  logoutBtnBg: string;
  logoutBtnBorder: string;
  statusBar: 'light' | 'dark';
};

export const lightAppearance: AppAppearanceColors = {
  bg: '#F5F3EE',
  surface: '#FFFFFF',
  surfaceElevated: '#FAFAF8',
  border: 'rgba(26, 53, 87, 0.12)',
  text: '#1A2332',
  textSecondary: '#3D4659',
  textMuted: '#6B7280',
  accent: '#B8973A',
  accentMuted: 'rgba(184, 151, 58, 0.12)',
  accentOnAccent: '#1A2332',
  primary: '#1A3557',
  danger: '#C0392B',
  inputBg: '#FFFFFF',
  inputBorder: 'rgba(26, 53, 87, 0.14)',
  tabBar: '#FFFFFF',
  tabBarBorder: 'rgba(26, 53, 87, 0.1)',
  chipBg: '#F0EDE6',
  chipActiveBg: 'rgba(184, 151, 58, 0.14)',
  chipActiveBorder: 'rgba(184, 151, 58, 0.45)',
  chipActiveText: '#8A6D1F',
  refineGradient: ['#FFFFFF', '#FAFAF8', '#F5F3EE'],
  statsStripBg: 'rgba(26, 53, 87, 0.06)',
  logoutBtnBg: 'rgba(26, 53, 87, 0.08)',
  logoutBtnBorder: 'rgba(26, 53, 87, 0.12)',
  statusBar: 'dark',
};

export const darkAppearance: AppAppearanceColors = {
  bg: '#1E2433',
  surface: '#2A3142',
  surfaceElevated: '#323A4D',
  border: 'rgba(255, 255, 255, 0.14)',
  text: '#F4F5F7',
  textSecondary: '#D1D5DE',
  textMuted: '#A8B0C0',
  accent: '#D4AF5A',
  accentMuted: 'rgba(212, 175, 90, 0.16)',
  accentOnAccent: '#1A2332',
  primary: '#5B8FD4',
  danger: '#F87171',
  inputBg: 'rgba(255, 255, 255, 0.08)',
  inputBorder: 'rgba(255, 255, 255, 0.14)',
  tabBar: '#252B3A',
  tabBarBorder: 'rgba(255, 255, 255, 0.1)',
  chipBg: 'rgba(255, 255, 255, 0.08)',
  chipActiveBg: 'rgba(212, 175, 90, 0.14)',
  chipActiveBorder: 'rgba(212, 175, 90, 0.45)',
  chipActiveText: '#D4AF5A',
  refineGradient: ['#2A3142', '#323A4D', '#1A3557'],
  statsStripBg: 'rgba(255, 255, 255, 0.06)',
  logoutBtnBg: 'rgba(255, 255, 255, 0.1)',
  logoutBtnBorder: 'rgba(255, 255, 255, 0.16)',
  statusBar: 'light',
};

export function getAppAppearanceColors(isDark: boolean): AppAppearanceColors {
  return isDark ? darkAppearance : lightAppearance;
}
