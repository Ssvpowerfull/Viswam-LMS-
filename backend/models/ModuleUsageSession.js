import mongoose from 'mongoose';
import {
  DEFAULT_MODULE_USAGE_TIMEZONE,
  MODULE_USAGE_END_REASONS,
  MODULE_USAGE_STATUSES,
} from '../constants/moduleUsage.js';

/**
 * One tracked visit to one module by one browser tab.
 *
 * `activeSeconds` is only ever advanced by bounded heartbeat/end intervals —
 * never derived from `endedAt - startedAt` — so a disconnected tab cannot
 * credit the time it was away.
 */
const moduleUsageSessionSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    /** Canonical school profile, when the user is attached to one. */
    schoolId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'School',
      default: null,
      index: true,
    },
    /** School-admin owner (User with role `admin`), for admin-scoped reports. */
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    userRole: { type: String, default: '' },
    moduleId: { type: String, required: true, index: true },
    /** Display name at the time of tracking. */
    moduleName: { type: String, default: '' },
    /** Persistent per-browser/device installation id. */
    clientId: { type: String, default: '' },
    clientPlatform: { type: String, enum: ['mobile', 'desktop', 'web', 'unknown'], default: 'unknown' },
    /** Per-tab id — regenerated on every page load. */
    tabId: { type: String, default: '' },
    /** `userId:moduleId:clientId:tabId:idempotencyKey` — makes start retries safe. */
    sessionKey: { type: String, required: true },
    idempotencyKey: { type: String, default: '' },
    startedAt: { type: Date, required: true },
    lastHeartbeatAt: { type: Date, required: true },
    endedAt: { type: Date, default: null },
    /** Monotonic heartbeat sequence; rejects reordered/replayed heartbeats. */
    lastSeq: { type: Number, default: 0, min: 0 },
    activeSeconds: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: MODULE_USAGE_STATUSES,
      default: 'active',
      index: true,
    },
    endReason: {
      type: String,
      enum: [...MODULE_USAGE_END_REASONS, null],
      default: null,
    },
    /** YYYY-MM-DD of `startedAt` in `timezone`. */
    dayKey: { type: String, required: true, index: true },
    timezone: { type: String, default: DEFAULT_MODULE_USAGE_TIMEZONE },
  },
  { timestamps: true },
);

/** Start idempotency: the same start payload can be retried safely. */
moduleUsageSessionSchema.index({ sessionKey: 1 }, { unique: true });

/**
 * At most one active session per user + module, platform-wide. Two tabs (or two
 * devices) in the same module cannot both accrue billable time; the loser gets
 * ownership info back instead of a second session.
 */
moduleUsageSessionSchema.index(
  { userId: 1, moduleId: 1 },
  { unique: true, partialFilterExpression: { status: 'active' } },
);

/** Reporting / sweeping access paths. */
moduleUsageSessionSchema.index({ userId: 1, moduleId: 1, dayKey: 1 });
moduleUsageSessionSchema.index({ userId: 1, dayKey: 1 });
moduleUsageSessionSchema.index({ userId: 1, startedAt: -1 });
moduleUsageSessionSchema.index({ schoolId: 1, dayKey: 1 });
moduleUsageSessionSchema.index({ moduleId: 1, dayKey: 1 });
moduleUsageSessionSchema.index({ status: 1, lastHeartbeatAt: 1 });

export default mongoose.model('ModuleUsageSession', moduleUsageSessionSchema);
