/** Keep in sync with `client/src/lib/brand.ts` */
export const PRODUCT_NAME = 'SkillHour';
export const COMPANY_NAME = 'Viswam Edutech';
export const PRODUCT_TAGLINE = 'One hour closer to success everyday';
export const APP_DISPLAY_NAME = `${PRODUCT_NAME} by ${COMPANY_NAME}`;

export function pageTitle(segment?: string): string {
  if (!segment?.trim()) return PRODUCT_NAME;
  return `${PRODUCT_NAME} | ${segment.trim()}`;
}

export const POWERED_BY = `Powered by ${COMPANY_NAME}`;
export const DEFAULT_META_DESCRIPTION = `${APP_DISPLAY_NAME} - ${PRODUCT_TAGLINE}`;
