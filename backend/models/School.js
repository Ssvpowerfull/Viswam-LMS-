import mongoose from 'mongoose';
import { CURRICULUM_BOARDS } from '../constants/boards.js';

const schoolDetailsSchema = {
  doorNo: { type: String, trim: true, default: '' },
  street: { type: String, trim: true, default: '' },
  area: { type: String, trim: true, default: '' },
  city: { type: String, trim: true, default: '' },
  district: { type: String, trim: true, default: '' },
  state: { type: String, trim: true, default: '' },
  medium: { type: String, trim: true, default: '' },
  classesFrom: { type: String, trim: true, default: '' },
  classesTo: { type: String, trim: true, default: '' },
  totalStrength: { type: String, trim: true, default: '' },
  schoolType: { type: String, trim: true, default: '' },
  photos: { type: [String], default: [] },
};

const productClassLicenseSchema = {
  classNumber: { type: String, trim: true, required: true },
  maxStrength: { type: Number, min: 1, required: true },
  /** Plain subject/category names licensed for this class (empty = all catalog subjects). */
  subjects: { type: [String], default: undefined },
};

const productAssignmentSchema = {
  productCode: { type: String, required: true, uppercase: true, trim: true },
  classesFrom: { type: String, trim: true, default: '' },
  classesTo: { type: String, trim: true, default: '' },
  /** Legacy default per class when classLicenses omitted */
  maxStrength: { type: Number, min: 1, default: 1 },
  /** Per-class copy count sold (preferred) */
  classLicenses: {
    type: [productClassLicenseSchema],
    default: undefined,
  },
};

const schoolSchema = new mongoose.Schema(
  {
    /** Display name of the school */
    name: {
      type: String,
      required: true,
      trim: true,
    },
    /** Unique identifier for the school (required on create) */
    schoolCode: {
      type: String,
      uppercase: true,
      trim: true,
      unique: true,
      sparse: true,
    },
    schoolLogo: { type: String, trim: true, default: '' },
    contactPerson: { type: String, trim: true, default: '' },
    phone: { type: String, trim: true, default: '' },
    secondaryContactPerson: { type: String, trim: true, default: '' },
    secondaryContactPhone: { type: String, trim: true, default: '' },
    place: { type: String, trim: true, default: '' },
    pin: { type: String, trim: true, default: '' },
    schoolDetails: {
      type: schoolDetailsSchema,
      default: () => ({}),
    },
    /** @deprecated Legacy — use primaryProductCode */
    board: {
      type: String,
      uppercase: true,
      trim: true,
      default: 'ASLI_EXCLUSIVE_SCHOOLS',
    },
    curriculumBoard: {
      type: String,
      uppercase: true,
      trim: true,
    },
    productCodes: {
      type: [String],
      default: [],
    },
    primaryProductCode: {
      type: String,
      uppercase: true,
      trim: true,
      default: 'VISWAM_PREP',
    },
    /** Each row = one sale line (same product may appear multiple times with different class ranges) */
    productAssignments: {
      type: [productAssignmentSchema],
      default: [],
    },
    isAsliPrepExclusive: {
      type: Boolean,
      default: false,
    },
    /** Login user (admin) for this school */
    adminUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBySuperAdminId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    createdBySuperAdminUsername: {
      type: String,
      trim: true,
      default: '',
    },
    ottRestrictions: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({}),
    },
  },
  { timestamps: true }
);

schoolSchema.index({ name: 1 });
schoolSchema.index({ schoolCode: 1 }, { unique: true, sparse: true });
schoolSchema.index({ adminUserId: 1 }, { unique: true, sparse: true });
schoolSchema.index({ isActive: 1 });
schoolSchema.index({ curriculumBoard: 1 });
schoolSchema.index({ 'schoolDetails.state': 1 });

export default mongoose.model('School', schoolSchema);
