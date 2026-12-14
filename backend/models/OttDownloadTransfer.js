import mongoose from 'mongoose';

/**
 * HUI-103: monthly quota ledger — bytes actually delivered by completed download responses, per user, video and
 * month. OttDownload stays the (persistent) offline entitlement; only this ledger counts toward the quota.
 */
const ottDownloadTransferSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true },
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', required: true },
    monthKey: { type: String, required: true },
    bytes: { type: Number, default: 0, min: 0 },
    lastTransferAt: { type: Date },
  },
  { timestamps: true },
);

ottDownloadTransferSchema.index({ userId: 1, contentId: 1, monthKey: 1 }, { unique: true });
ottDownloadTransferSchema.index({ schoolId: 1, monthKey: 1 });
ottDownloadTransferSchema.index({ userId: 1, monthKey: 1 });

export default mongoose.model('OttDownloadTransfer', ottDownloadTransferSchema);
