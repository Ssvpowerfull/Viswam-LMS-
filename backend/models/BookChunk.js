import mongoose from 'mongoose';

const bookChunkSchema = new mongoose.Schema(
  {
    bookId: { type: mongoose.Schema.Types.ObjectId, ref: 'BookKnowledgeBase', required: true, index: true },
    contentId: { type: mongoose.Schema.Types.ObjectId, ref: 'Content', index: true },
    chunkIndex: { type: Number, required: true },
    text: { type: String, required: true },
    pageStart: { type: Number },
    pageEnd: { type: Number },
    chapter: { type: String, default: '' },
    topic: { type: String, default: '' },
    subtopic: { type: String, default: '' },
    wordCount: { type: Number, default: 0 },
    board: { type: String, default: '' },
    classNumber: { type: String, default: '' },
    subject: { type: String, default: '' },
    tokenCount: { type: Number, default: 0 },
    embedding: { type: [Number], default: [] },
    embeddingModel: { type: String, default: '' },
  },
  { timestamps: true },
);

bookChunkSchema.index({ bookId: 1, chunkIndex: 1 }, { unique: true });

export default mongoose.model('BookChunk', bookChunkSchema);
