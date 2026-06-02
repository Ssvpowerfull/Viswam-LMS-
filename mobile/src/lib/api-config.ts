/**
 * Production LMS API origin.
 * Use HTTPS Vercel domain; it proxies `/api/*` and `/uploads/*` to DigitalOcean.
 */
export const PRODUCTION_API_URL = 'https://viswam-lms-frontend.vercel.app';

/**
 * Set `EXPO_PUBLIC_API_URL` in `.env`:
 * - Production / Expo Go on phone: Vercel URL above
 * - Local backend on simulator: http://localhost:5000
 * - Physical device + local backend: http://YOUR_LAN_IP:5000
 */
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') || PRODUCTION_API_URL;
