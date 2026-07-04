import mongoose from 'mongoose';

const promptVersionSchema = new mongoose.Schema(
  {
    version: { type: String, required: true },
    systemPrompt: { type: String, default: '' },
    templatePrompt: { type: String, default: '' },
    validationPrompt: { type: String, default: '' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdAt: { type: Date, default: Date.now },
    note: { type: String, default: '' },
  },
  { _id: true },
);

const aiStudioPromptSchema = new mongoose.Schema(
  {
    tool: { type: String, required: true, unique: true, index: true },
    toolName: { type: String, default: '' },
    systemPrompt: { type: String, default: '' },
    templatePrompt: { type: String, default: '' },
    validationPrompt: { type: String, default: '' },
    activeVersion: { type: String, default: '1.0.0' },
    history: [promptVersionSchema],
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true },
);

export default mongoose.model('AiStudioPrompt', aiStudioPromptSchema);
