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

const periodSubtopicSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true },
    sortOrder: { type: Number, default: 0 },
    description: { type: String, trim: true, default: '' },
    items: { type: [periodItemSchema], default: [] },
  },
  { _id: true },
);

/** Platform-wide period slots per product — shared by every school licensed for that product. */
const productPeriodSchema = new mongoose.Schema(
  {
    productCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
      index: true,
    },
    label: { type: String, required: true, trim: true },
    sortOrder: { type: Number, default: 0 },
    description: { type: String, trim: true, default: '' },
    /** @deprecated Prefer subtopics — kept for older periods without subtopic grouping */
    items: { type: [periodItemSchema], default: [] },
    /** Named subtopics inside a period (e.g. "Algebra", "Fractions") each with their own videos */
    subtopics: { type: [periodSubtopicSchema], default: [] },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

productPeriodSchema.index({ productCode: 1, sortOrder: 1 });

export default mongoose.model('ProductPeriod', productPeriodSchema);
