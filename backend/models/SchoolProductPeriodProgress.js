import mongoose from 'mongoose';

/** School admin progress through a product-wide period (content checks + period complete). */
const schoolProductPeriodProgressSchema = new mongoose.Schema(
  {
    schoolAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    periodId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ProductPeriod',
      required: true,
      index: true,
    },
    completedContentIds: {
      type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Content' }],
      default: [],
    },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);

schoolProductPeriodProgressSchema.index({ schoolAdminId: 1, periodId: 1 }, { unique: true });

export default mongoose.model('SchoolProductPeriodProgress', schoolProductPeriodProgressSchema);
