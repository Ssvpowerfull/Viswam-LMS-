/** Production Abacus API on Railway (override with EXPO_PUBLIC_ABACUS_API_URL if needed). */
export const ABACUS_PRODUCTION_API_URL =
  'https://viswam-abacus-backend-production.up.railway.app';

export const ABACUS_API_BASE_URL =
  process.env.EXPO_PUBLIC_ABACUS_API_URL?.replace(/\/$/, '') || ABACUS_PRODUCTION_API_URL;
