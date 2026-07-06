import mongoose from 'mongoose';

const detailFieldSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    details: { type: String, default: '', trim: true },
  },
  { _id: false },
);

const dailyDoseSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['word', 'question'], required: true },
    /** Legacy calendar day label (YYYY-MM-DD UTC). */
    publishDate: { type: String, trim: true },
    /** When this slot becomes visible (24h rotation). */
    slotStartsAt: { type: Date, index: true },
    slotEndsAt: { type: Date, index: true },
    queueOrder: { type: Number, default: 0 },
    heading: { type: String, default: '', trim: true },
    word: { type: String, default: '', trim: true },
    detailFields: { type: [detailFieldSchema], default: [] },
    question: { type: String, default: '', trim: true },
    answer: { type: String, default: '', trim: true },
    thinkSeconds: { type: Number, default: 30, min: 5, max: 300 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

dailyDoseSchema.index({ type: 1, slotStartsAt: 1 });
dailyDoseSchema.index({ type: 1, publishDate: 1 });
dailyDoseSchema.index({ type: 1, isActive: 1, slotStartsAt: -1 });

export default mongoose.model('DailyDose', dailyDoseSchema);
