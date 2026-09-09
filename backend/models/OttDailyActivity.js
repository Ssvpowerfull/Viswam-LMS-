import mongoose from 'mongoose';

/**
 * Per-user calendar-day OTT watch totals.
 * Used for super-admin engagement reports (MAU/WAU/DAU, month watch time,
 * days active >= 10 min — judged per user in the users table, and on the
 * day's combined total in the school/platform summaries).
 */
const ottDailyActivitySchema = new mongoose.Schema(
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
      required: true,
      index: true,
    },
    /** YYYY-MM-DD in UTC */
    dayKey: { type: String, required: true, index: true },
    watchSeconds: { type: Number, default: 0, min: 0 },
    sessions: { type: Map, of: Number, default: undefined },
  },
  { timestamps: true },
);

ottDailyActivitySchema.index({ userId: 1, dayKey: 1 }, { unique: true });
ottDailyActivitySchema.index({ schoolId: 1, dayKey: 1 });
ottDailyActivitySchema.index({ schoolId: 1, watchSeconds: 1, dayKey: 1 });

export default mongoose.model('OttDailyActivity', ottDailyActivitySchema);
