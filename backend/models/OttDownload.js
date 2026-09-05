import mongoose from 'mongoose';

/** Locked offline entitlement — students cannot delete via API. */
const ottDownloadSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', required: true },
    bytes: { type: Number, required: true, min: 0 },
    monthKey: { type: String, required: true, index: true },
    title: { type: String, default: '' },
    fileUrl: { type: String, default: '' },
    thumbnailUrl: { type: String, default: '' },
    /** Public subtitle sidecar URL captured at download time (may be ''). */
    subtitleUrl: { type: String, default: '' },
    subtitleLanguage: { type: String, default: 'en' },
    duration: { type: Number, default: 0 },
    locked: { type: Boolean, default: true },
  },
  { timestamps: true },
);

ottDownloadSchema.index({ userId: 1, contentId: 1 }, { unique: true });
ottDownloadSchema.index({ schoolId: 1, monthKey: 1 });

export default mongoose.model('OttDownload', ottDownloadSchema);
