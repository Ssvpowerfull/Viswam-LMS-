import mongoose from 'mongoose';

// Separate counters are optional so legacy combined progress is not presented as
// evidence that a video was watched through either particular delivery mode.
const playbackProgressSchema = new mongoose.Schema({
  progressPercent: { type: Number, default: 0, min: 0, max: 100 },
  watchTimeSeconds: { type: Number, default: 0, min: 0 },
  lastWatchedAt: { type: Date },
  sessions: { type: Map, of: Number, default: undefined },
  platformSeconds: {
    mobile: { type: Number, default: 0, min: 0 },
    desktop: { type: Number, default: 0, min: 0 },
    web: { type: Number, default: 0, min: 0 },
  },
}, { _id: false });

const ottWatchProgressSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      index: true,
    },
    contentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Content',
      required: true,
    },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Subject' },
    title: { type: String, trim: true, default: '' },
    positionSeconds: { type: Number, default: 0, min: 0 },
    durationSeconds: { type: Number, default: 0, min: 0 },
    watchTimeSeconds: { type: Number, default: 0, min: 0 },
    progressPercent: { type: Number, default: 0, min: 0, max: 100 },
    completed: { type: Boolean, default: false },
    lastWatchedAt: { type: Date, default: Date.now },
    xpAwardedForComplete: { type: Boolean, default: false },
    stream: { type: playbackProgressSchema, default: undefined },
    download: { type: playbackProgressSchema, default: undefined },
    monthlyProgress: { type: Map, of: playbackProgressSchema, default: undefined },
    /** Watch seconds split by the app that played the video. Older rows leave these at 0. */
    platformSeconds: {
      mobile: { type: Number, default: 0, min: 0 },
      desktop: { type: Number, default: 0, min: 0 },
      web: { type: Number, default: 0, min: 0 },
    },
  },
  { timestamps: true },
);

ottWatchProgressSchema.index({ userId: 1, contentId: 1 }, { unique: true });
ottWatchProgressSchema.index({ userId: 1, lastWatchedAt: -1 });

export default mongoose.model('OttWatchProgress', ottWatchProgressSchema);
