/**
 * NEW-SEC-02: secrets come only from the environment. A missing secret is an error, never a built-in
 * fallback (a known fallback lets anyone with the code sign login tokens). Read on use: index.js loads
 * .env after the imports run.
 */
export function requiredSecret(name) {
  const value = String(process.env[name] || '').trim();
  if (!value) {
    throw new Error(`${name} is not set. Set it in backend/.env (there is no built-in fallback).`);
  }
  return value;
}

export const jwtSecret = () => requiredSecret('JWT_SECRET');
