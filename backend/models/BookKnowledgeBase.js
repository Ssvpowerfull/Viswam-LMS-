import mongoose from 'mongoose';

const pipelineStageSchema = new mongoose.Schema(
  {
    stage: { type: String, required: true },
    status: { type: String, enum: ['pending', 'active', 'done', 'error'], default: 'pending' },
    progress: { type: Number, default: 0, min: 0, max: 100 },
    message: { type: String, default: '' },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  { _id: false },
);

const bookKnowledgeBaseSchema = new mongoose.Schema(
  {
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', required: true, index: true },
    title: { type: String, required: true, trim: true },
    board: { type: String, default: '', index: true },
    productCode: { type: String, default: '', index: true },
    subject: { type: String, default: '', index: true },
    classNumber: { type: String, default: '', index: true },
    coverImageUrl: { type: String, default: '' },
    fileUrl: { type: String, default: '' },
    status: {
      type: String,
      enum: ['pending', 'processing', 'indexed', 'ready', 'error'],
      default: 'pending',
      index: true,
    },
    pipeline: [pipelineStageSchema],
    chunkCount: { type: Number, default: 0 },
    pageCount: { type: Number, default: 0 },
    tokenEstimate: { type: Number, default: 0 },
    storageBytes: { type: Number, default: 0 },
    errorMessage: { type: String, default: '' },
    indexedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    superAdminUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

bookKnowledgeBaseSchema.index({ board: 1, classNumber: 1, subject: 1 });

export default mongoose.model('BookKnowledgeBase', bookKnowledgeBaseSchema);
