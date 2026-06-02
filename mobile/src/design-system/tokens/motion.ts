/** Smooth, premium motion — instant theme switch has no animation. */

export const duration = {
  instant: 0,
  fast: 150,
  normal: 250,
  slow: 400,
} as const;

export const easing = {
  standard: 'cubic-bezier(0.4, 0, 0.2, 1)',
  enter: 'cubic-bezier(0, 0, 0.2, 1)',
  exit: 'cubic-bezier(0.4, 0, 1, 1)',
  spring: 'cubic-bezier(0.34, 1.56, 0.64, 1)',
} as const;

export const pressScale = {
  default: 0.98,
  subtle: 0.99,
} as const;
