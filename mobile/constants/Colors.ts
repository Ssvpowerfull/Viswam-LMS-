/** Viswam OTT - classical light theme (ivory, navy, restrained gold). */
export const Colors = {
  background: '#F8F6F1',
  surface: '#FFFFFF',
  surfaceSubtle: '#F2EFE8',

  border: '#E0D9CE',
  borderStrong: '#C8BFB0',

  primary: '#1A3557',
  primaryForeground: '#FFFFFF',
  accent: '#B8973A',
  accentLight: '#F5EDDA',

  text: '#1A1A1A',
  textSecondary: '#5C5A54',
  muted: '#9E9890',

  error: '#C0392B',
  errorBg: '#FDF0EE',
  success: '#1E7B52',
  successBg: '#EDF7F2',

  overlay: 'rgba(26, 53, 87, 0.08)',
} as const;

export type AppColor = keyof typeof Colors;
