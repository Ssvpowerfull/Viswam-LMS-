import mongoose from 'mongoose';

const pathTopicFolderSchema = new mongoose.Schema(
  {
    productCode: {
      type: String,
      required: true,
      uppercase: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    parentFolderId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PathTopicFolder',
      default: null,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: String,
      default: 'super-admin',
    },
  },
  { timestamps: true },
);

pathTopicFolderSchema.index({ productCode: 1, parentFolderId: 1, sortOrder: 1, name: 1 });
pathTopicFolderSchema.index(
  { productCode: 1, parentFolderId: 1, name: 1 },
  { unique: true },
);

export default mongoose.model('PathTopicFolder', pathTopicFolderSchema);
