import mongoose from 'mongoose';

/** Per-user streaming view count for an OTT video (view limit enforcement). */
const ottVideoViewSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', required: true, index: true },
    totalViews: { type: Number, default: 0, min: 0 },
    /** null = unlimited (copied from school settings at first view). */
    maxViews: { type: Number, default: null, min: 1 },
    lastViewedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

ottVideoViewSchema.index({ userId: 1, contentId: 1 }, { unique: true });
ottVideoViewSchema.index({ schoolId: 1, contentId: 1 });

export default mongoose.model('OttVideoView', ottVideoViewSchema);
