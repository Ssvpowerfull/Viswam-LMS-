/** Large, breathable spacing - enterprise SaaS rhythm. */

export const spacing = {
  '0': 0,
  '1': 4,
  '2': 8,
  '3': 12,
  '4': 16,
  '5': 20,
  '6': 24,
  '8': 32,
  '10': 40,
  '12': 48,
  '16': 64,
  /** Legacy aliases */
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

export const layout = {
  screenPadding: 20,
  sectionGap: 24,
  cardPadding: 20,
  minTouchTarget: 44,
  maxContentWidth: 720,
  sidebarWidth: 280,
  topBarHeight: 56,
} as const;
