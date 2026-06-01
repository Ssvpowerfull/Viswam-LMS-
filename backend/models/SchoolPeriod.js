import mongoose from 'mongoose';

const periodItemSchema = new mongoose.Schema(
  {
    contentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Content',
      required: true,
    },
    sortOrder: { type: Number, default: 0 },
  },
  { _id: false },
);

const schoolPeriodSchema = new mongoose.Schema(
  {
    schoolAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    /** When set, only students in this class see the period. Omit for all classes in the school. */
    classId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Class',
      default: null,
      index: true,
    },
    label: { type: String, required: true, trim: true },
    sortOrder: { type: Number, default: 0 },
    description: { type: String, trim: true, default: '' },
    items: { type: [periodItemSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

schoolPeriodSchema.index({ schoolAdminId: 1, sortOrder: 1 });
schoolPeriodSchema.index({ schoolAdminId: 1, classId: 1, sortOrder: 1 });

export default mongoose.model('SchoolPeriod', schoolPeriodSchema);
