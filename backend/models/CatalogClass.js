import mongoose from 'mongoose';

/** Platform-wide class slot for a book product (super admin curriculum). */
const catalogClassSchema = new mongoose.Schema(
  {
    productCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    classNumber: {
      type: String,
      required: true,
      trim: true,
    },
    label: {
      type: String,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true },
);

catalogClassSchema.index({ productCode: 1, classNumber: 1 }, { unique: true });
catalogClassSchema.index({ productCode: 1, isActive: 1 });

export default mongoose.model('CatalogClass', catalogClassSchema);
