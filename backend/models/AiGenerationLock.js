import mongoose from 'mongoose';

const aiGenerationLockSchema = new mongoose.Schema(
  {
    scopeKey: { type: String, required: true, unique: true, index: true },
    lockedBy: { type: String, default: '' },
    createdAt: { type: Date, default: Date.now },
    expiresAt: { type: Date, required: true, index: true },
  },
  { timestamps: false },
);

export default mongoose.model('AiGenerationLock', aiGenerationLockSchema);
