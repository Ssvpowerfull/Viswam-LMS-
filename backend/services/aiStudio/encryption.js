import crypto from 'crypto';
import { jwtSecret } from '../../utils/requiredSecret.js';

const ALGO = 'aes-256-gcm';

function masterKey() {
  // NEW-SEC-02: no built-in key; same key as before whenever JWT_SECRET was set.
  const raw = process.env.AI_STUDIO_ENCRYPTION_KEY || jwtSecret();
  return crypto.createHash('sha256').update(String(raw)).digest();
}

export function encryptSecret(plain) {
  const text = String(plain || '');
  if (!text) return { encryptedKey: '', iv: '' };
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGO, masterKey(), iv);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    encryptedKey: Buffer.concat([enc, tag]).toString('base64'),
    iv: iv.toString('base64'),
  };
}

export function decryptSecret(encryptedKey, iv) {
  if (!encryptedKey || !iv) return '';
  try {
    const data = Buffer.from(encryptedKey, 'base64');
    const ivBuf = Buffer.from(iv, 'base64');
    const tag = data.subarray(data.length - 16);
    const enc = data.subarray(0, data.length - 16);
    const decipher = crypto.createDecipheriv(ALGO, masterKey(), ivBuf);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString('utf8');
  } catch {
    return '';
  }
}

export function maskSecret(secret) {
  const s = String(secret || '');
  if (s.length <= 8) return '••••••••';
  return `${s.slice(0, 4)}••••${s.slice(-4)}`;
}
