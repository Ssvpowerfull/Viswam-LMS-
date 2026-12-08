import mongoose from 'mongoose';

const examDraftSchema = new mongoose.Schema({
  examId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Exam',
    required: true,
  },
  userId: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: true,
  },
  answers: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  questionTimings: {
    type: mongoose.Schema.Types.Mixed,
    default: {},
  },
  startedAt: {
    type: Date,
    default: Date.now,
  },
  status: {
    type: String,
    enum: ['in_progress', 'submitted'],
    default: 'in_progress',
  },
}, {
  timestamps: true,
});

examDraftSchema.index({ examId: 1, userId: 1, status: 1 });

export default mongoose.model('ExamDraft', examDraftSchema);
