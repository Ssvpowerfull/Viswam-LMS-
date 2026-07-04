import mongoose from 'mongoose';

const providerKeySchema = new mongoose.Schema(
  {
    provider: { type: String, required: true },
    encryptedKey: { type: String, default: '' },
    iv: { type: String, default: '' },
    model: { type: String, default: '' },
    baseUrl: { type: String, default: '' },
    lastTestedAt: { type: Date },
    lastTestOk: { type: Boolean, default: false },
    lastTestMessage: { type: String, default: '' },
  },
  { _id: false },
);

const aiStudioSettingsSchema = new mongoose.Schema(
  {
    singletonKey: { type: String, default: 'default', unique: true },
    defaultProvider: { type: String, default: 'gemini' },
    defaultModel: { type: String, default: '' },
    embeddingModel: { type: String, default: 'text-embedding-004' },
    providers: [providerKeySchema],
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export default mongoose.model('AiStudioSettings', aiStudioSettingsSchema);
