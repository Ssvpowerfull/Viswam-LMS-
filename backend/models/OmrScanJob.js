import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  owner: { type: String, required: true },
  sessionId: { type: String, required: true },
  captureId: { type: String, required: true },
  state: { type: String, enum: ['QUEUED', 'PROCESSING', 'VALIDATING', 'COMPLETED', 'NEEDS_REVIEW', 'FAILED'], default: 'QUEUED' },
  progress: { type: Number, min: 0, max: 100, default: 0 },
  stage: { type: String, default: 'Waiting for worker' },
  input: mongoose.Schema.Types.Mixed,
  result: mongoose.Schema.Types.Mixed,
  error: String,
  lease: String,
  leaseUntil: Date,
  startedAt: Date,
  finishedAt: Date,
  timings: { type: mongoose.Schema.Types.Mixed, default: {} },
}, { timestamps: true });
schema.index({ owner: 1, sessionId: 1, captureId: 1 }, { unique: true });
schema.index({ state: 1, leaseUntil: 1, createdAt: 1 });
export default mongoose.model('OmrScanJob', schema);
