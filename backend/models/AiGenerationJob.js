import mongoose from 'mongoose';

const jobStepSchema = new mongoose.Schema(
  {
    step: { type: String, required: true },
    label: { type: String, default: '' },
    status: { type: String, enum: ['pending', 'active', 'done', 'error'], default: 'pending' },
    startedAt: { type: Date },
    completedAt: { type: Date },
  },
  { _id: false },
);

const aiGenerationJobSchema = new mongoose.Schema(
  {
    bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'BookKnowledgeBase', index: true },
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content' },
    tool: { type: String, required: true },
    board: { type: String, default: '' },
    classNumber: { type: String, default: '' },
    subject: { type: String, default: '' },
    topic: { type: String, default: '' },
    subtopic: { type: String, default: '' },
    variants: { type: Number, default: 1 },
    difficulty: { type: String, default: 'medium' },
    language: { type: String, default: 'en' },
    creativity: { type: Number, default: 0.7 },
    batchSize: { type: Number, default: 1 },
    status: {
      type: String,
      enum: ['queued', 'running', 'completed', 'failed', 'cancelled'],
      default: 'queued',
      index: true,
    },
    steps: [jobStepSchema],
    progress: { type: Number, default: 0, min: 0, max: 100 },
    recordIds: [{ type: mongoose.Schema.Types.ObjectId, ref: 'AiGenerationRecord' }],
    errorMessage: { type: String, default: '' },
    estimatedCostUsd: { type: Number, default: 0 },
    estimatedTokens: { type: Number, default: 0 },
    actualCostUsd: { type: Number, default: 0 },
    actualTokens: { type: Number, default: 0 },
    startedAt: { type: Date },
    completedAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    superAdminUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export default mongoose.model('AiGenerationJob', aiGenerationJobSchema);
