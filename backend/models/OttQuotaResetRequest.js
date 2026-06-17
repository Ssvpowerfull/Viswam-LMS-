import mongoose from 'mongoose';

const ottQuotaResetRequestSchema = new mongoose.Schema(
  {
    schoolId: { type: mongoose.Schema.Types.ObjectId, ref: 'School', required: true, index: true },
    schoolName: { type: String, default: '' },
    monthKey: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ['pending', 'approved', 'rejected'],
      default: 'pending',
      index: true,
    },
    message: { type: String, default: '', maxlength: 500 },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    requestedByRole: { type: String, enum: ['admin', 'teacher'], required: true },
    requestedByName: { type: String, default: '' },
    requestedByEmail: { type: String, default: '' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: '', maxlength: 500 },
  },
  { timestamps: true },
);

ottQuotaResetRequestSchema.index(
  { schoolId: 1, monthKey: 1, status: 1 },
  { partialFilterExpression: { status: 'pending' } },
);

export default mongoose.model('OttQuotaResetRequest', ottQuotaResetRequestSchema);
