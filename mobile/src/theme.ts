/** VISWAM LMS mobile — premium brand palette */
/** Matches web Viswam OTT Studio mint palette */
export const colors = {
  navy: '#0B1F3A',
  navyLight: '#102B4E',
  emerald: '#00A86B',
  emeraldDark: '#008F5A',
  gold: '#D4AF37',
  bg: '#f0fdf4',
  bgGradientTop: '#ecfdf5',
  bgDark: '#070B12',
  surface: '#FFFFFF',
  surfaceMint: '#ecfdf5',
  fieldDark: '#334155',
  fieldBorder: '#475569',
  surfaceLight: '#334155',
  text: '#0F172A',
  textMuted: '#64748B',
  border: '#e2e8f0',
  borderMint: '#a7f3d0',
  danger: '#EF4444',
  white: '#FFFFFF',
  /** Soroban frame, beads, and practice session UI — sync with client/src/lib/abacus-theme.ts */
  abacus: {
    pageBg: '#f0fdf4',
    panelAbacus: '#fff7ed',
    panelQuestion: '#ffffff',
    border: '#fdba74',
    borderLight: '#ffedd5',
    frame: '#18181b',
    frameBorder: '#09090b',
    rod: '#3f3f46',
    heavenBead: '#fb923c',
    earthBead: '#e11d48',
    earthBeadLight: '#fb7185',
    valueBox: '#fff7ed',
    highlight: '#fde68a',
    accent: '#ea580c',
    accentDark: '#c2410c',
  },
} as const;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  pill: 999,
} as const;
