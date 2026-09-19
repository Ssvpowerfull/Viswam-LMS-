import PlatformRequestMinute from '../models/PlatformRequestMinute.js';

/**
 * Lightweight Application Server request telemetry.
 * Enable with PLATFORM_REQUEST_TELEMETRY=1.
 * Does not log bodies, Authorization headers, or credentials.
 */
const buffer = new Map();
let flushTimer = null;

function minuteBucket(d = new Date()) {
  return new Date(Math.floor(d.getTime() / 60000) * 60000);
}

function ensureFlush() {
  if (flushTimer) return;
  flushTimer = setInterval(() => {
    flush().catch(() => {});
  }, 15000);
  if (typeof flushTimer.unref === 'function') flushTimer.unref();
}

async function flush() {
  if (!buffer.size) return;
  const entries = [...buffer.entries()];
  buffer.clear();
  for (const [key, agg] of entries) {
    const bucketStart = new Date(Number(key));
    const sample = (agg.durations || []).slice(0, 200);
    await PlatformRequestMinute.findOneAndUpdate(
      { bucketStart },
      {
        $inc: {
          total: agg.total,
          success2xx: agg.success2xx,
          client4xx: agg.client4xx,
          server5xx: agg.server5xx,
          sumDurationMs: agg.sumDurationMs,
          requestBytes: agg.requestBytes,
          responseBytes: agg.responseBytes,
        },
        $push: { durations: { $each: sample, $slice: -500 } },
        $setOnInsert: { bucketStart },
      },
      { upsert: true },
    ).catch(() => {});
  }
}

export function platformRequestTelemetryMiddleware(req, res, next) {
  if (process.env.PLATFORM_REQUEST_TELEMETRY !== '1') return next();
  if (!req.path?.startsWith('/api')) return next();
  // Skip high-churn heartbeat paths from polluting latency samples optionally still counted
  const start = Date.now();
  const reqBytes = Number(req.headers['content-length'] || 0) || 0;
  res.on('finish', () => {
    try {
      const duration = Date.now() - start;
      const key = String(minuteBucket().getTime());
      const agg = buffer.get(key) || {
        total: 0,
        success2xx: 0,
        client4xx: 0,
        server5xx: 0,
        sumDurationMs: 0,
        requestBytes: 0,
        responseBytes: 0,
        durations: [],
      };
      agg.total += 1;
      const code = res.statusCode || 0;
      if (code >= 200 && code < 400) agg.success2xx += 1;
      else if (code >= 400 && code < 500) agg.client4xx += 1;
      else if (code >= 500) agg.server5xx += 1;
      agg.sumDurationMs += duration;
      agg.requestBytes += reqBytes;
      agg.responseBytes += Number(res.getHeader?.('content-length') || 0) || 0;
      if (agg.durations.length < 200) agg.durations.push(duration);
      buffer.set(key, agg);
      ensureFlush();
    } catch {
      /* ignore */
    }
  });
  next();
}
