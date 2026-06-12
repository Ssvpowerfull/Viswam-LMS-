/** Official product and company naming for SkillHour. */
export const PRODUCT_NAME = "SkillHour";
export const COMPANY_NAME = "Viswam Edutech";
export const PRODUCT_TAGLINE = "One hour closer to success everyday";
export const APP_DISPLAY_NAME = `${PRODUCT_NAME} by ${COMPANY_NAME}`;

/** Browser tab title: `SkillHour | Login` */
export function pageTitle(segment?: string): string {
  if (!segment?.trim()) return PRODUCT_NAME;
  return `${PRODUCT_NAME} | ${segment.trim()}`;
}

export function setDocumentTitle(segment?: string): void {
  if (typeof document !== "undefined") {
    document.title = pageTitle(segment);
  }
}

/** Footer / powered-by line */
export const POWERED_BY = `Powered by ${COMPANY_NAME}`;

/** Default meta description */
export const DEFAULT_META_DESCRIPTION = `${APP_DISPLAY_NAME} — ${PRODUCT_TAGLINE}`;
