/** Production LMS API on DigitalOcean (override in `.env` for local dev). */
export const PRODUCTION_API_URL = 'http://206.189.179.75:5000';

/**
 * Set `EXPO_PUBLIC_API_URL` in `.env`:
 * - Production / Expo Go on phone: DigitalOcean URL above
 * - Local backend on simulator: http://localhost:5000
 * - Physical device + local backend: http://YOUR_LAN_IP:5000
 */
export const API_BASE_URL =
  process.env.EXPO_PUBLIC_API_URL?.replace(/\/$/, '') || PRODUCTION_API_URL;
