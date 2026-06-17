import mongoose from 'mongoose';

/** Per-teacher progress through a product-wide period (content checks + period complete). */
const teacherProductPeriodProgressSchema = new mongoose.Schema(
  {
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Teacher',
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

teacherProductPeriodProgressSchema.index({ teacherId: 1, periodId: 1 }, { unique: true });

export default mongoose.model('TeacherProductPeriodProgress', teacherProductPeriodProgressSchema);
