import mongoose from 'mongoose';

/**
 * Coarse request telemetry aggregates (no URLs with secrets, no PII).
 * Optional — populated by platformRequestTelemetry middleware when enabled.
 */
const platformRequestMinuteSchema = new mongoose.Schema(
  {
    bucketStart: { type: Date, required: true, index: true },
    total: { type: Number, default: 0 },
    success2xx: { type: Number, default: 0 },
    client4xx: { type: Number, default: 0 },
    server5xx: { type: Number, default: 0 },
    sumDurationMs: { type: Number, default: 0 },
    requestBytes: { type: Number, default: 0 },
    responseBytes: { type: Number, default: 0 },
    /** Rough latency buckets for percentile approximation */
    durations: { type: [Number], default: [] },
  },
  { timestamps: true },
);

platformRequestMinuteSchema.index({ bucketStart: 1 }, { unique: true });
platformRequestMinuteSchema.index({ bucketStart: 1 }, { expireAfterSeconds: 45 * 86400 });

export default mongoose.model('PlatformRequestMinute', platformRequestMinuteSchema);
