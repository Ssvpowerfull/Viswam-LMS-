'use strict';

/**
 * HUI-018: production API origin. Placeholder until the real HTTPS API domain exists (blocker B1) —
 * a packaged build then fails closed (cannot connect) instead of sending tokens over plain HTTP.
 */
const PRODUCTION_API_URL = 'https://skillhour-api-production.up.railway.app';
const LOCAL_API_URL = 'http://localhost:5000';

function isPrivateLanApi(url) {
  try {
    const { hostname } = new URL(url);
    if (hostname === 'localhost' || hostname === '127.0.0.1') return true;
    if (hostname.startsWith('192.168.')) return true;
    if (hostname.startsWith('10.')) return true;
    const m = /^172\.(\d+)\./.exec(hostname);
    if (m) {
      const second = Number(m[1]);
      if (second >= 16 && second <= 31) return true;
    }
    return false;
  } catch {
    return false;
  }
}

/** Packaged builds only ever proxy to https://; plain HTTP (localhost/LAN) is for development. */
function resolveApiProxyTarget({ isPackaged, isDev, env = {}, configTarget = '', log = console }) {
  const fromEnv = String(env.VISWAM_API_URL || '').trim();
  const useLocal = env.VISWAM_USE_LOCAL_API === '1' || env.VISWAM_USE_LOCAL_API === 'true' || (isDev && !fromEnv);
  const target = (useLocal && !fromEnv ? LOCAL_API_URL : fromEnv || String(configTarget || '').trim() || PRODUCTION_API_URL)
    .replace(/\/$/, '');
  if (isPackaged && !target.startsWith('https://')) {
    log.error(`[api] refusing non-HTTPS API target in a packaged build: ${target} — using ${PRODUCTION_API_URL}`);
    return PRODUCTION_API_URL;
  }
  return target;
}

module.exports = { PRODUCTION_API_URL, LOCAL_API_URL, isPrivateLanApi, resolveApiProxyTarget };
