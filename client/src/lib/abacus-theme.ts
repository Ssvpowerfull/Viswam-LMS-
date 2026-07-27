import { isDesktopApp } from '@/lib/is-desktop-app';

/** Abacus practice palette — keep in sync with mobile/src/theme.ts `colors.abacus` */
export const ABACUS_THEME = {
  /** Soroban kit (practice session) */
  pageBg: '#faf8f5',
  panelAbacus: '#fff7ed',
  panelQuestion: '#ffffff',
  border: '#fdba74',
  borderLight: '#ffedd5',
  frame: '#18181b',
  frameBorder: '#09090b',
  rod: '#3f3f46',
  heavenBead: '#f97316',
  earthBead: '#38bdf8',
  earthBeadLight: '#7dd3fc',
  valueBox: '#fff7ed',
  highlight: '#fde68a',
  accent: '#ea580c',
  accentDark: '#c2410c',
} as const;

/**
 * Page background for Abacus shells. Desktop EXE follows light/dark tokens;
 * web/browser keeps the classic cream Abacus surface.
 */
export function abacusPageBg(): string {
  return isDesktopApp() ? 'var(--m-bg)' : ABACUS_THEME.pageBg;
}

/** VISWAM portal / dashboards / Know Abacus page */
export const ABACUS_BRAND = {
  navy: '#0B1F3A',
  navyLight: '#102B4E',
  navyMid: '#123456',
  emerald: '#00A86B',
  emeraldDark: '#008F5A',
  emeraldLight: '#ecfdf5',
  emeraldBorder: '#a7f3d0',
  gold: '#D4AF37',
  pageBg: '#f0fdf4',
  surface: '#ffffff',
  text: '#0F172A',
  textMuted: '#64748B',
} as const;
