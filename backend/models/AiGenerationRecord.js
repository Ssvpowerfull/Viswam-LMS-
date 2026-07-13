import mongoose from 'mongoose';

const aiGenerationRecordSchema = new mongoose.Schema(
  {
    bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'BookKnowledgeBase', index: true },
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', index: true },
    jobId: { type: mongoose.Schema.Types.ObjectId, ref: 'AiGenerationJob', index: true },
    tool: { type: String, required: true, index: true },
    toolName: { type: String, default: '' },
    sourceType: { type: String, default: 'book_rag', index: true },
    reviewStatus: { type: String, default: 'approved', index: true },
    title: { type: String, default: '', index: true },
    thumbnailUrl: { type: String, default: '' },
    board: { type: String, default: '', index: true },
    classNumber: { type: String, default: '', index: true },
    subject: { type: String, default: '', index: true },
    topic: { type: String, default: '', index: true },
    subtopic: { type: String, default: '' },
    variant: { type: Number, default: 1 },
    difficulty: { type: String, default: 'medium' },
    language: { type: String, default: 'en' },
    creativity: { type: Number, default: 0.7 },
    structuredContent: { type: mongoose.Schema.Types.Mixed, default: {} },
    markdown: { type: String, default: '' },
    status: {
      type: String,
      enum: ['draft', 'generating', 'ready', 'error', 'archived'],
      default: 'ready',
      index: true,
    },
    generationTimeMs: { type: Number, default: 0 },
    promptVersion: { type: String, default: '' },
    model: { type: String, default: '' },
    provider: { type: String, default: 'gemini' },
    costUsd: { type: Number, default: 0 },
    tokensInput: { type: Number, default: 0 },
    tokensOutput: { type: Number, default: 0 },
    ragChunkCount: { type: Number, default: 0 },
    bookTextUsed: { type: Boolean, default: false },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} },
    pdfMetadata: {
      generatedAt: Date,
      fileSizeBytes: Number,
      pageCount: Number,
    },
    validation: {
      valid: { type: Boolean, default: true },
      issues: [{ type: String }],
      repaired: { type: Boolean, default: false },
    },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    superAdminUserId: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

aiGenerationRecordSchema.index({ createdAt: -1 });
aiGenerationRecordSchema.index({ bookId: 1, tool: 1, variant: 1 });

export default mongoose.model('AiGenerationRecord', aiGenerationRecordSchema);
