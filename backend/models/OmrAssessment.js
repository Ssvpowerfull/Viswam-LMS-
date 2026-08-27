import mongoose from 'mongoose';

const omrQuestionSchema = new mongoose.Schema(
  {
    number: { type: Number, required: true, min: 1 },
    subject: { type: String, trim: true },
    correctAnswers: {
      type: [String],
      required: true,
      validate: {
        validator: (v) => Array.isArray(v) && v.length > 0,
        message: 'At least one correct answer is required',
      },
    },
    marks: { type: Number, required: true, min: 0, default: 1 },
    negativeMarks: { type: Number, min: 0, default: 0 },
  },
  { _id: false },
);

const omrAssessmentSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    productCode: { type: String, required: true, trim: true, uppercase: true },
    productName: { type: String, trim: true },
    classNumber: { type: String, required: true, trim: true },
    subject: { type: String, required: true, trim: true },
    /** Short exam label e.g. OT-1, Midterm */
    examName: { type: String, trim: true },
    /** Exact "Program" bubble label on the physical sheet (see omrScanService.OMR_PROGRAM_LABELS). */
    program: { type: String, trim: true },
    /** Exact "Test Name" bubble label on the physical sheet (see omrScanService.OMR_TEST_NAME_LABELS). */
    testName: { type: String, trim: true },
    /** Academic stream / combination e.g. M, MP, MBIC, MBIPC, MPC, MBC */
    stream: { type: String, trim: true, uppercase: true },
    examDate: { type: Date },
    durationMinutes: { type: Number, min: 1, default: 30 },
    totalQuestions: { type: Number, required: true, min: 1 },
    totalMarks: { type: Number, required: true, min: 0 },
    /** Number of roll columns intentionally used on this paper (2–10). */
    rollNumberLength: { type: Number, min: 2, max: 10, default: 10 },
    /** Short rolls normally start in column 1; right alignment is optional. */
    rollNumberAlignment: { type: String, enum: ['left', 'right'], default: 'left' },
    questionPaperUrl: { type: String, trim: true },
    questionPaperType: {
      type: String,
      enum: ['pdf', 'images', 'none'],
      default: 'none',
    },
    questionPaperImages: [{ type: String, trim: true }],
    questions: { type: [omrQuestionSchema], default: [] },
    /**
     * Legacy manual school list — visibility is now program-based via productCode
     * matching each school's licensed products. Kept for older records only.
     */
    targetSchoolAdminIds: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'User',
      },
    ],
    /** Optional section filter; empty = all sections. */
    sections: [{ type: String, trim: true, uppercase: true }],
    status: {
      type: String,
      enum: ['draft', 'published', 'closed'],
      default: 'draft',
      index: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    publishedAt: { type: Date },
    instructions: { type: String, trim: true },
  },
  { timestamps: true },
);

omrAssessmentSchema.index({ productCode: 1, classNumber: 1, status: 1 });
omrAssessmentSchema.index({ targetSchoolAdminIds: 1, status: 1 });
omrAssessmentSchema.index({ examDate: -1 });

export default mongoose.model('OmrAssessment', omrAssessmentSchema);
