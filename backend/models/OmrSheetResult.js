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
    studentNameSource: { type: String, enum: ['roster', 'account', 'manual'] },
    /** False when no student matched this roll number within the school — surfaced to the teacher. */
    studentFound: { type: Boolean },
    classNumber: { type: String, trim: true },
    section: { type: String, trim: true, uppercase: true },
    productCode: { type: String, trim: true, uppercase: true },
    imageUrl: { type: String, required: true, trim: true },
    /** Perspective-corrected/aligned sheet image, saved by the CV scan. */
    correctedImageUrl: { type: String, trim: true },
    /** Bubble answers keyed by question number, e.g. { "1": ["A"], "5": ["A","C"] } */
    answers: { type: Map, of: [String], default: {} },
    /** Where rollNumber/answers came from — set by the CV scan or teacher's manual taps. */
    scanSource: { type: String, enum: ['scanned', 'manual'], default: 'manual' },
    /** "Program" bubble the scanner read off the sheet (see omrScanService.OMR_PROGRAM_LABELS). */
    scannedProgram: { type: String, trim: true },
    scannedProgramConfidence: { type: Number, min: 0, max: 1 },
    /** "Test Name" bubble the scanner read off the sheet. */
    scannedTestName: { type: String, trim: true },
    scannedTestNameConfidence: { type: Number, min: 0, max: 1 },
    rollNumberConfidence: { type: Number, min: 0, max: 1 },
    /** Overall CV decode confidence for the sheet (0..1). */
    scanConfidence: { type: Number, min: 0, max: 1 },
    /** True when the scanned Program/Test Name bubble doesn't match the assessment picked for grading. */
    programMismatch: { type: Boolean, default: false },
    testNameMismatch: { type: Boolean, default: false },
    scanWarnings: [{ type: String, trim: true }],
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

omrSheetResultSchema.index({ assessmentId: 1, schoolAdminId: 1, section: 1, rollNumber: 1 });
omrSheetResultSchema.index({ assessmentId: 1, schoolAdminId: 1, percentage: -1 });
omrSheetResultSchema.index({ studentId: 1, assessmentId: 1 });

export default mongoose.model('OmrSheetResult', omrSheetResultSchema);
