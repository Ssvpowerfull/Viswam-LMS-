import mongoose from 'mongoose';

/**
 * Minute-bucket concurrency snapshots for peak / trend charts.
 * Written by presence/playback services; no PII.
 */
const platformConcurrencySnapshotSchema = new mongoose.Schema(
  {
    bucketStart: { type: Date, required: true, index: true },
    onlineUsers: { type: Number, default: 0, min: 0 },
    activeSessions: { type: Number, default: 0, min: 0 },
    concurrentViewers: { type: Number, default: 0, min: 0 },
    playbackSessions: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true },
);

platformConcurrencySnapshotSchema.index(
  { bucketStart: 1 },
  { unique: true, expireAfterSeconds: 60 * 86400 },
);

export default mongoose.model('PlatformConcurrencySnapshot', platformConcurrencySnapshotSchema);
