import mongoose from 'mongoose';

/**
 * School (admin) + product (book): which classes are licensed and how many
 * copies (maxStrength) were sold — locks enrollment capacity per class.
 */
const schoolProductScopeSchema = new mongoose.Schema(
  {
    adminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    productCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    classLicenses: [
      {
        classId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Class',
          required: true,
        },
        /** Book copies sold = max students allowed in this class for this product */
        maxStrength: {
          type: Number,
          required: true,
          min: 1,
        },
        isLocked: {
          type: Boolean,
          default: true,
        },
      },
    ],
  },
  { timestamps: true },
);

schoolProductScopeSchema.index({ adminId: 1, productCode: 1 }, { unique: true });
schoolProductScopeSchema.index({ adminId: 1, 'classLicenses.classId': 1 });

export default mongoose.model('SchoolProductScope', schoolProductScopeSchema);
