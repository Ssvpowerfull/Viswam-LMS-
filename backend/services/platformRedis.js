/**
 * Optional Redis for hot presence counters.
 * Falls back to Mongo when REDIS_URL is unset or Redis is unreachable.
 * Never logs connection strings or credentials.
 */
import { createRequire } from 'module';

let client = null;
let initTried = false;
let available = false;

export function isRedisConfigured() {
  return Boolean(process.env.REDIS_URL || process.env.REDIS_HOST);
}

export async function getRedis() {
  if (initTried) return available ? client : null;
  initTried = true;
  if (!isRedisConfigured()) return null;
  try {
    const require = createRequire(import.meta.url);
    const Redis = require('ioredis');
    const url = process.env.REDIS_URL;
    client = url
      ? new Redis(url, { maxRetriesPerRequest: 1, enableOfflineQueue: false, lazyConnect: true })
      : new Redis({
          host: process.env.REDIS_HOST,
          port: Number(process.env.REDIS_PORT || 6379),
          password: process.env.REDIS_PASSWORD || undefined,
          maxRetriesPerRequest: 1,
          enableOfflineQueue: false,
          lazyConnect: true,
        });
    client.on('error', () => {
      available = false;
    });
    await client.connect();
    await client.ping();
    available = true;
    return client;
  } catch {
    available = false;
    client = null;
    return null;
  }
}

export async function redisSetPresence(userId, sessionId, ttlSeconds = 90) {
  const r = await getRedis();
  if (!r) return false;
  try {
    const key = `pi:presence:${userId}:${sessionId}`;
    await r.set(key, '1', 'EX', ttlSeconds);
    await r.sadd('pi:presence:sessions', `${userId}:${sessionId}`);
    await r.expire('pi:presence:sessions', 86400);
    return true;
  } catch {
    return false;
  }
}

export async function redisClearPresence(userId, sessionId) {
  const r = await getRedis();
  if (!r) return false;
  try {
    await r.del(`pi:presence:${userId}:${sessionId}`);
    await r.srem('pi:presence:sessions', `${userId}:${sessionId}`);
    return true;
  } catch {
    return false;
  }
}
