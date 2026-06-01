import mongoose from 'mongoose';

const ottWatchlistItemSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    contentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Content',
      required: true,
    },
  },
  { timestamps: true },
);

ottWatchlistItemSchema.index({ userId: 1, contentId: 1 }, { unique: true });

export default mongoose.model('OttWatchlistItem', ottWatchlistItemSchema);
