import mongoose from 'mongoose';

/** Audit log for Super Admin Platform Intelligence access (no secrets). */
const platformAnalyticsAuditSchema = new mongoose.Schema(
  {
    actorUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    action: { type: String, required: true, trim: true, maxlength: 120 },
    path: { type: String, trim: true, maxlength: 240, default: '' },
    querySummary: { type: String, trim: true, maxlength: 500, default: '' },
    ipHash: { type: String, trim: true, maxlength: 64, default: '' },
  },
  { timestamps: true },
);

platformAnalyticsAuditSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 86400 });

export default mongoose.model('PlatformAnalyticsAudit', platformAnalyticsAuditSchema);
