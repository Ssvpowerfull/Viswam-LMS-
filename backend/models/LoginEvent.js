import mongoose from 'mongoose';

/**
 * One successful school-user sign-in.
 * `lastLogin` on the account is only the latest timestamp, so a date report
 * needs this row to survive later logins.
 */
const loginEventSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      required: true,
      index: true,
    },
    role: {
      type: String,
      enum: ['student', 'teacher', 'admin'],
      required: true,
    },
    username: { type: String, default: '' },
    fullName: { type: String, default: '' },
    email: { type: String, default: '' },
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null,
      index: true,
    },
    schoolName: { type: String, default: '' },
    loggedInAt: { type: Date, required: true },
    /** YYYY-MM-DD in Asia/Kolkata. */
    dayKey: { type: String, required: true, index: true },
  },
  { timestamps: true },
);

loginEventSchema.index({ dayKey: 1, loggedInAt: -1 });
loginEventSchema.index({ userId: 1, dayKey: 1 });

export default mongoose.model('LoginEvent', loginEventSchema);
