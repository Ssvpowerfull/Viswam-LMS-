import { rateLimit, ipKeyGenerator } from 'express-rate-limit';

const WINDOW_MS = 15 * 60 * 1000;
const tooMany = { success: false, message: 'Too many failed sign-in attempts. Please wait 15 minutes and try again.' };

export function loginAccountKey(req) {
  const id = String(req.body?.username ?? req.body?.email ?? '').trim().toLowerCase();
  return `${ipKeyGenerator(req.ip || '')}|${id}`;
}

const common = {
  windowMs: WINDOW_MS,
  skipSuccessfulRequests: true, // only failed sign-ins count
  skip: (req) => req.method !== 'POST',
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: tooMany,
};

/**
 * Brute-force guard for the sign-in endpoints (S-4). In-memory store:
 * shortcut: counts are per Node process and reset on restart; use a shared store (e.g. Redis) when running several instances.
 */
export const loginRateLimit = [
  rateLimit({ ...common, limit: 10, keyGenerator: loginAccountKey }), // one account from one address
  rateLimit({ ...common, limit: 100 }), // many usernames from one address
];
