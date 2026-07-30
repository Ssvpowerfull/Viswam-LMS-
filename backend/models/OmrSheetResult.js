import mongoose from 'mongoose';

/**
 * One student OMR sheet attempt (from teacher scan or later CV pipeline).
 */
const omrSheetResultSchema = new mongoose.Schema(
  {
    assessmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'OmrAssessment',
      required: true,
      index: true,
    },
    schoolAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    teacherId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
    },
    rollNumber: { type: String, trim: true, index: true },
    studentName: { type: String, trim: true },
    classNumber: { type: String, trim: true },
    section: { type: String, trim: true, uppercase: true },
    productCode: { type: String, trim: true, uppercase: true },
    imageUrl: { type: String, required: true, trim: true },
    /** Bubble answers keyed by question number, e.g. { "1": ["A"], "5": ["A","C"] } */
    answers: { type: Map, of: [String], default: {} },
    status: {
      type: String,
      enum: ['pending', 'processed', 'error', 'manual'],
      default: 'pending',
      index: true,
    },
    processError: { type: String, trim: true },
    marksObtained: { type: Number, default: 0 },
    totalMarks: { type: Number, default: 0 },
    correctCount: { type: Number, default: 0 },
    wrongCount: { type: Number, default: 0 },
    skippedCount: { type: Number, default: 0 },
    percentage: { type: Number, default: 0 },
    rankClass: { type: Number },
    rankSection: { type: Number },
    rankSchool: { type: Number },
    processedAt: { type: Date },
    batchId: { type: String, trim: true, index: true },
  },
  { timestamps: true },
);

omrSheetResultSchema.index({ assessmentId: 1, rollNumber: 1 });
omrSheetResultSchema.index({ assessmentId: 1, schoolAdminId: 1, percentage: -1 });
omrSheetResultSchema.index({ studentId: 1, assessmentId: 1 });

export default mongoose.model('OmrSheetResult', omrSheetResultSchema);
