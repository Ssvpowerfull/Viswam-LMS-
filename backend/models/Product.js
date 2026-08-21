import mongoose from 'mongoose';

const productSchema = new mongoose.Schema(
  {
    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      trim: true,
      default: '',
    },
    /**
     * Superadmin product family for grouping (e.g. Risers, Winners, Prime, Abacus).
     * Used in catalog pickers and Superadmin Products UI.
     */
    productGroup: {
      type: String,
      trim: true,
      default: '',
    },
    /**
     * When true, the product is visible to Admin/Teacher/Student dashboards
     * without school or user assignment (Vocational Courses, Edutalks).
     */
    openAccess: {
      type: Boolean,
      default: false,
    },
    /** Dashboard / catalog poster image URL (uploaded via super-admin). */
    posterUrl: {
      type: String,
      trim: true,
      default: '',
    },
    /** Full platform (videos, workbooks, OTT) vs limited school bundle */
    isPremium: {
      type: Boolean,
      default: false,
    },
    allowedContentTypes: {
      type: [String],
      default: ['Video', 'Audio', 'TextBook', 'Workbook', 'Material', 'Homework'],
    },
    /** class_based = subjects per class; level_based = categories per level */
    structureType: {
      type: String,
      enum: ['class_based', 'level_based'],
      default: 'class_based',
    },
    /** Class numbers (class-based) or level numbers (level-based), e.g. 1, 2, 3. */
    catalogClassNumbers: {
      type: [String],
      default: [],
    },
    /** When true, catalogSubjects apply to every class in catalogClassNumbers. */
    sameSubjectsForAllClasses: {
      type: Boolean,
      default: true,
    },
    /** Subject names (class-based) — shared list when sameSubjectsForAllClasses is true. */
    catalogSubjects: {
      type: [String],
      default: [],
    },
    /** Per-class subject lists when sameSubjectsForAllClasses is false. Keys = class number strings. */
    subjectsByClass: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
    /** Category names (level-based) — same role as subjects, per level. */
    catalogCategories: {
      type: [String],
      default: [],
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    sortOrder: {
      type: Number,
      default: 0,
    },
    /** When true, periods use Period → Subtopic → Videos; when false, Period → Videos (legacy). */
    periodUseSubtopics: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true },
);

productSchema.index({ code: 1 });
productSchema.index({ isActive: 1, sortOrder: 1 });

export default mongoose.model('Product', productSchema);
