import mongoose from 'mongoose';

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
  },
  { timestamps: true },
);

ottWatchProgressSchema.index({ userId: 1, contentId: 1 }, { unique: true });
ottWatchProgressSchema.index({ userId: 1, lastWatchedAt: -1 });

export default mongoose.model('OttWatchProgress', ottWatchProgressSchema);
