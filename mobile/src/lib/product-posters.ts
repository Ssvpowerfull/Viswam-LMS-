import type { ImageSourcePropType } from 'react-native';
import { API_BASE_URL, WEB_APP_URL } from '@/src/lib/api';

/**
 * Product poster artwork for dashboard "My Programs" rails.
 *
 * Bundled JPEGs in `mobile/assets/products/` (offline). Remote fallback:
 * `{WEB_APP_URL}/products/<key>.png` from `client/public/products/`.
 */
export const PRODUCT_POSTERS: Record<string, ImageSourcePropType> = {
  eel: require('@/assets/products/eel.jpg'),
  iit_prime: require('@/assets/products/iit_prime.jpg'),
  iit_risers: require('@/assets/products/iit_risers.jpg'),
  iit_winners: require('@/assets/products/iit_winners.jpg'),
  abacus: require('@/assets/products/abacus.jpg'),
  vedic_math: require('@/assets/products/vedic_math.jpg'),
};

export function normalizePosterKey(key?: string): string {
  return String(key || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

export function resolveProductPosterPreviewUrl(
  posterUrl?: string | null,
  cacheKey?: string | null,
): string | undefined {
  if (!posterUrl?.trim()) return undefined;
  const raw = posterUrl.trim();
  let url: string;
  if (raw.startsWith('http://') || raw.startsWith('https://')) {
    url = raw;
  } else {
    const base = API_BASE_URL.replace(/\/$/, '');
    if (base) url = raw.startsWith('/') ? `${base}${raw}` : `${base}/${raw}`;
    else url = raw.startsWith('/') ? raw : `/${raw}`;
  }
  const bust = cacheKey || posterUrl;
  if (!bust) return url;
  const sep = url.includes('?') ? '&' : '?';
  return `${url}${sep}v=${encodeURIComponent(String(bust))}`;
}

export function getProductPoster(
  key?: string,
  posterUrl?: string | null,
  cacheKey?: string | null,
): ImageSourcePropType | undefined {
  const custom = resolveProductPosterPreviewUrl(posterUrl, cacheKey || posterUrl);
  if (custom) return { uri: custom };
  const normalized = normalizePosterKey(key);
  if (!normalized) return undefined;
  if (PRODUCT_POSTERS[normalized]) return PRODUCT_POSTERS[normalized];
  const base = WEB_APP_URL.replace(/\/$/, '');
  return { uri: `${base}/products/${normalized}.png` };
}
