import type { ImageSourcePropType } from 'react-native';
import { WEB_APP_URL } from '@/src/lib/api';

/**
 * Product poster artwork for dashboard "My Programs" rails.
 *
 * **Primary (recommended):** drop PNGs in `client/public/products/` on the web
 * project and deploy — the app loads them from `{WEB_APP_URL}/products/<key>.png`.
 *
 * **Offline / bundled:** add files under `mobile/assets/products/` and uncomment
 * the matching `require()` below (overrides remote URL).
 *
 * Poster spec: 2:3 portrait, 600×900 px, PNG/JPG, < ~300 KB.
 * See `client/public/products/README.md` for filenames.
 */
export const PRODUCT_POSTERS: Record<string, ImageSourcePropType> = {
  // eel: require('../../assets/products/eel.png'),
  // iit_prime: require('../../assets/products/iit_prime.png'),
  // iit_risers: require('../../assets/products/iit_risers.png'),
  // iit_winners: require('../../assets/products/iit_winners.png'),
  // financial_literacy: require('../../assets/products/financial_literacy.png'),
  // reasoning_aptitude: require('../../assets/products/reasoning_aptitude.png'),
};

export function getProductPoster(key?: string): ImageSourcePropType | undefined {
  if (!key) return undefined;
  if (PRODUCT_POSTERS[key]) return PRODUCT_POSTERS[key];
  const base = WEB_APP_URL.replace(/\/$/, '');
  return { uri: `${base}/products/${key}.png` };
}
