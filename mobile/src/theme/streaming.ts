/** Legacy streaming tokens — prefer useAppAppearance() for theme-aware UI. */
import { darkAppearance, lightAppearance } from './app-appearance';

export const STREAMING_BG = darkAppearance.bg;
export const STREAMING_SURFACE = darkAppearance.surface;
export const STREAMING_BORDER = darkAppearance.border;
export const STREAMING_GOLD = darkAppearance.accent;
export const STREAMING_TEXT = darkAppearance.text;
export const STREAMING_TEXT_MUTED = darkAppearance.textMuted;

export { darkAppearance, lightAppearance, getAppAppearanceColors } from './app-appearance';
export type { AppAppearanceColors } from './app-appearance';
