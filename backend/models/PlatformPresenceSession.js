import mongoose from 'mongoose';

/**
 * Authenticated presence heartbeat (web / mobile / TV / desktop).
 * One document per (userId, sessionId). Multiple devices = multiple sessions;
 * unique online users are counted by distinct userId with fresh lastSeenAt.
 */
const platformPresenceSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    institutionId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null,
      index: true,
    },
    role: {
      type: String,
      enum: ['student', 'teacher', 'admin', 'super-admin'],
      required: true,
      index: true,
    },
    clientType: {
      type: String,
      enum: ['web', 'mobile', 'tv', 'desktop', 'unknown'],
      default: 'unknown',
      index: true,
    },
    /** Stable client-generated session id (not browser-tab unique). */
    sessionId: { type: String, required: true, trim: true, maxlength: 128 },
    activityType: {
      type: String,
      enum: ['browsing', 'examination', 'download', 'playback', 'other'],
      default: 'browsing',
      index: true,
    },
    lastSeenAt: { type: Date, required: true, index: true },
  },
  { timestamps: true },
);

platformPresenceSessionSchema.index({ userId: 1, sessionId: 1 }, { unique: true });
platformPresenceSessionSchema.index({ lastSeenAt: -1, role: 1 });
platformPresenceSessionSchema.index({ lastSeenAt: -1, clientType: 1 });
platformPresenceSessionSchema.index({ lastSeenAt: -1, institutionId: 1 });
/** TTL safety net: drop records idle > 24h (online window is 90s in service). */
platformPresenceSessionSchema.index({ lastSeenAt: 1 }, { expireAfterSeconds: 86400 });

export default mongoose.model('PlatformPresenceSession', platformPresenceSessionSchema);
