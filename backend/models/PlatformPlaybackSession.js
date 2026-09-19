import mongoose from 'mongoose';

/**
 * Active media playback heartbeat. Paused/stopped sessions set status != playing
 * and are excluded from concurrent viewer counts immediately.
 */
const platformPlaybackSessionSchema = new mongoose.Schema(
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
    contentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Content',
      default: null,
      index: true,
    },
    sessionId: { type: String, required: true, trim: true, maxlength: 128 },
    clientType: {
      type: String,
      enum: ['web', 'mobile', 'tv', 'desktop', 'unknown'],
      default: 'unknown',
      index: true,
    },
    status: {
      type: String,
      enum: ['playing', 'paused', 'stopped'],
      default: 'playing',
      index: true,
    },
    positionSeconds: { type: Number, default: 0, min: 0 },
    lastSeenAt: { type: Date, required: true, index: true },
    startedAt: { type: Date, default: Date.now },
  },
  { timestamps: true },
);

platformPlaybackSessionSchema.index({ userId: 1, sessionId: 1, contentId: 1 }, { unique: true });
platformPlaybackSessionSchema.index({ status: 1, lastSeenAt: -1 });
platformPlaybackSessionSchema.index({ lastSeenAt: -1, institutionId: 1 });
platformPlaybackSessionSchema.index({ lastSeenAt: 1 }, { expireAfterSeconds: 86400 });

export default mongoose.model('PlatformPlaybackSession', platformPlaybackSessionSchema);
