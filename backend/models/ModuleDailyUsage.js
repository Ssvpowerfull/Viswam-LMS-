import mongoose from 'mongoose';
import { DEFAULT_MODULE_USAGE_TIMEZONE } from '../constants/moduleUsage.js';

/**
 * Per-user, per-module, per-calendar-day active totals.
 *
 * Rebuildable from ModuleUsageSession at any time — see
 * `backend/scripts/rebuild-module-daily-usage.mjs`.
 */
const moduleDailyUsageSchema = new mongoose.Schema(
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
      default: null,
      index: true,
    },
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    userRole: { type: String, default: '' },
    moduleId: { type: String, required: true, index: true },
    moduleName: { type: String, default: '' },
    /** YYYY-MM-DD in `timezone`. */
    dayKey: { type: String, required: true, index: true },
    timezone: { type: String, default: DEFAULT_MODULE_USAGE_TIMEZONE },
    totalActiveSeconds: { type: Number, default: 0, min: 0 },
    platformSeconds: {
      mobile: { type: Number, default: 0, min: 0 },
      desktop: { type: Number, default: 0, min: 0 },
      web: { type: Number, default: 0, min: 0 },
      unknown: { type: Number, default: 0, min: 0 },
    },
    sessionCount: { type: Number, default: 0, min: 0 },
    firstStartedAt: { type: Date, default: null },
    lastEndedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

/** One row per user + module + day — the $inc upsert target. */
moduleDailyUsageSchema.index({ userId: 1, moduleId: 1, dayKey: 1 }, { unique: true });

/** Report access paths. */
moduleDailyUsageSchema.index({ userId: 1, dayKey: 1 });
moduleDailyUsageSchema.index({ schoolId: 1, dayKey: 1 });
moduleDailyUsageSchema.index({ schoolId: 1, moduleId: 1, dayKey: 1 });
moduleDailyUsageSchema.index({ moduleId: 1, dayKey: 1 });
moduleDailyUsageSchema.index({ dayKey: 1, userRole: 1 });
moduleDailyUsageSchema.index({ dayKey: 1, totalActiveSeconds: -1 });

export default mongoose.model('ModuleDailyUsage', moduleDailyUsageSchema);
